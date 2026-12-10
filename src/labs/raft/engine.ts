export type NodeRole = "Follower" | "Candidate" | "Leader";
export type RaftPhase = "election" | "vote" | "replicate" | "commit";

export interface LogEntry {
  term: number;
  cmd: string;
}

export interface RaftNode {
  id: number;
  name: string;
  role: NodeRole;
  term: number;
  votedFor: number | null;
  votesReceived: number[];
  alive: boolean;
  electionTimer: number;
  electionTimeout: number;
  log: LogEntry[];
  commitIndex: number;
}

export type RpcKind = "RequestVote" | "VoteReply" | "AppendEntries" | "AppendReply";

export interface RpcPacket {
  id: number;
  kind: RpcKind;
  from: number;
  to: number;
  term: number;
  granted?: boolean;
  entries?: LogEntry[];
  leaderCommit?: number;
  success?: boolean;
  matchIndex?: number;
  progress: number;
  dropped: boolean;
}

export interface RaftClusterState {
  tickCount: number;
  nodes: RaftNode[];
  packets: RpcPacket[];
  nextPacketId: number;
  packetLossPct: number;
  allowDoubleVoteBug: boolean;
  lastPhase: RaftPhase;
  events: string[];
  splitBrainDetected: boolean;
}

export function createRaftCluster(allowDoubleVoteBug = false): RaftClusterState {
  const timeouts = [8, 11, 14, 17, 20];
  const nodes: RaftNode[] = timeouts.map((t, idx) => ({
    id: idx + 1,
    name: `N${idx + 1}`,
    role: "Follower",
    term: 1,
    votedFor: null,
    votesReceived: [],
    alive: true,
    electionTimer: 0,
    electionTimeout: t,
    log: [],
    commitIndex: -1,
  }));

  return {
    tickCount: 0,
    nodes,
    packets: [],
    nextPacketId: 1,
    packetLossPct: 0,
    allowDoubleVoteBug,
    lastPhase: "election",
    events: ["Cluster initialized: 5 followers in term 1"],
    splitBrainDetected: false,
  };
}

function deterministicDrop(packetId: number, lossPct: number): boolean {
  if (lossPct <= 0) return false;
  const bucket = ((packetId * 37 + 13) % 100);
  return bucket < lossPct;
}

function pushEvent(state: RaftClusterState, msg: string): void {
  state.events = [`[t=${state.tickCount}] ${msg}`, ...state.events].slice(0, 12);
}

export function startElection(state: RaftClusterState, nodeId: number): RaftClusterState {
  const next = structuredClone(state);
  const node = next.nodes.find((n) => n.id === nodeId);
  if (!node || !node.alive) return next;

  node.role = "Candidate";
  node.term += 1;
  node.votedFor = node.id;
  node.votesReceived = [node.id];
  node.electionTimer = 0;
  next.lastPhase = "election";
  pushEvent(next, `${node.name} started election for term ${node.term}`);

  for (const peer of next.nodes) {
    if (peer.id !== node.id) {
      const pid = next.nextPacketId++;
      next.packets.push({
        id: pid,
        kind: "RequestVote",
        from: node.id,
        to: peer.id,
        term: node.term,
        progress: 0.15,
        dropped: deterministicDrop(pid, next.packetLossPct),
      });
    }
  }
  return next;
}

export function triggerConcurrentElection(state: RaftClusterState): RaftClusterState {
  // Start two simultaneous elections in the same target term to stress-test split-vote safety
  let next = structuredClone(state);
  const targetTerm = Math.max(...next.nodes.map((n) => n.term)) + 1;

  for (const candId of [1, 3]) {
    const node = next.nodes.find((n) => n.id === candId);
    if (!node || !node.alive) continue;
    node.role = "Candidate";
    node.term = targetTerm;
    node.votedFor = node.id;
    node.votesReceived = [node.id];
    node.electionTimer = 0;
    for (const peer of next.nodes) {
      if (peer.id !== node.id) {
        const pid = next.nextPacketId++;
        next.packets.push({
          id: pid,
          kind: "RequestVote",
          from: node.id,
          to: peer.id,
          term: targetTerm,
          progress: 0.2,
          dropped: false,
        });
      }
    }
  }
  next.lastPhase = "election";
  pushEvent(next, `Concurrent candidates N1 & N3 entered term ${targetTerm}`);
  return next;
}

export function submitClientWrite(state: RaftClusterState, cmd: string): RaftClusterState {
  const next = structuredClone(state);
  const leader = next.nodes.find((n) => n.alive && n.role === "Leader");
  if (!leader) {
    pushEvent(next, `Write "${cmd}" rejected: no active Leader`);
    return next;
  }
  leader.log.push({ term: leader.term, cmd });
  next.lastPhase = "replicate";
  pushEvent(next, `Leader ${leader.name} appended "${cmd}" at index ${leader.log.length - 1}`);
  sendHeartbeats(next, leader);
  return next;
}

export function toggleNodeAlive(state: RaftClusterState, nodeId: number): RaftClusterState {
  const next = structuredClone(state);
  const node = next.nodes.find((n) => n.id === nodeId);
  if (!node) return next;
  node.alive = !node.alive;
  if (!node.alive) {
    node.role = "Follower";
    pushEvent(next, `${node.name} crashed`);
  } else {
    node.role = "Follower";
    node.electionTimer = 0;
    pushEvent(next, `${node.name} recovered as Follower`);
  }
  return checkSplitBrain(next);
}

function sendHeartbeats(state: RaftClusterState, leader: RaftNode): void {
  for (const peer of state.nodes) {
    if (peer.id !== leader.id) {
      const pid = state.nextPacketId++;
      state.packets.push({
        id: pid,
        kind: "AppendEntries",
        from: leader.id,
        to: peer.id,
        term: leader.term,
        entries: structuredClone(leader.log),
        leaderCommit: leader.commitIndex,
        progress: 0.15,
        dropped: deterministicDrop(pid, state.packetLossPct),
      });
    }
  }
}

export function stepRaftCluster(state: RaftClusterState): RaftClusterState {
  const next = structuredClone(state);
  next.tickCount += 1;

  // 1. Advance packets and deliver those reaching progress >= 1.0
  const remaining: RpcPacket[] = [];
  for (const pkt of next.packets) {
    pkt.progress += 0.35;
    if (pkt.progress >= 1.0) {
      if (!pkt.dropped) {
        deliverPacket(next, pkt);
      }
    } else {
      remaining.push(pkt);
    }
  }
  next.packets = remaining;

  // 2. Advance node timers
  for (const node of next.nodes) {
    if (!node.alive) continue;
    if (node.role === "Leader") {
      if (next.tickCount % 4 === 0) {
        sendHeartbeats(next, node);
      }
    } else {
      node.electionTimer += 1;
      if (node.electionTimer >= node.electionTimeout) {
        node.role = "Candidate";
        node.term += 1;
        node.votedFor = node.id;
        node.votesReceived = [node.id];
        node.electionTimer = 0;
        next.lastPhase = "election";
        pushEvent(next, `${node.name} timed out -> Candidate (term ${node.term})`);
        for (const peer of next.nodes) {
          if (peer.id !== node.id) {
            const pid = next.nextPacketId++;
            next.packets.push({
              id: pid,
              kind: "RequestVote",
              from: node.id,
              to: peer.id,
              term: node.term,
              progress: 0.1,
              dropped: deterministicDrop(pid, next.packetLossPct),
            });
          }
        }
      }
    }
  }

  return checkSplitBrain(next);
}

function deliverPacket(state: RaftClusterState, pkt: RpcPacket): void {
  const target = state.nodes.find((n) => n.id === pkt.to);
  if (!target || !target.alive) return;

  if (pkt.term > target.term) {
    target.term = pkt.term;
    target.role = "Follower";
    target.votedFor = null;
  }

  switch (pkt.kind) {
    case "RequestVote": {
      const canVote = state.allowDoubleVoteBug
        ? pkt.term >= target.term // BUG: allows voting multiple times in the same term!
        : pkt.term >= target.term && (target.votedFor === null || target.votedFor === pkt.from);

      if (canVote) {
        target.votedFor = pkt.from;
        target.electionTimer = 0;
      }
      state.lastPhase = "vote";
      const pid = state.nextPacketId++;
      state.packets.push({
        id: pid,
        kind: "VoteReply",
        from: target.id,
        to: pkt.from,
        term: target.term,
        granted: canVote,
        progress: 0.15,
        dropped: deterministicDrop(pid, state.packetLossPct),
      });
      break;
    }
    case "VoteReply": {
      if (
        target.role === "Candidate" &&
        pkt.term === target.term &&
        pkt.granted &&
        !target.votesReceived.includes(pkt.from)
      ) {
        target.votesReceived.push(pkt.from);
        const majority = Math.floor(state.nodes.length / 2) + 1;
        if (target.votesReceived.length >= majority) {
          target.role = "Leader";
          target.electionTimer = 0;
          state.lastPhase = "replicate";
          pushEvent(state, `${target.name} won majority (${target.votesReceived.length}/5) in term ${target.term}`);
          sendHeartbeats(state, target);
        }
      }
      break;
    }
    case "AppendEntries": {
      if (pkt.term < target.term) return;
      target.role = "Follower";
      target.electionTimer = 0;
      if (pkt.entries && pkt.entries.length >= target.log.length) {
        target.log = structuredClone(pkt.entries);
      }
      if (typeof pkt.leaderCommit === "number" && pkt.leaderCommit > target.commitIndex) {
        target.commitIndex = Math.min(pkt.leaderCommit, target.log.length - 1);
      }
      const pid = state.nextPacketId++;
      state.packets.push({
        id: pid,
        kind: "AppendReply",
        from: target.id,
        to: pkt.from,
        term: target.term,
        success: true,
        matchIndex: target.log.length - 1,
        progress: 0.15,
        dropped: deterministicDrop(pid, state.packetLossPct),
      });
      break;
    }
    case "AppendReply": {
      if (target.role === "Leader" && pkt.success && typeof pkt.matchIndex === "number") {
        if (pkt.matchIndex > target.commitIndex && target.log.length > pkt.matchIndex) {
          const acks = state.nodes.filter(
            (n) => n.alive && n.log.length > pkt.matchIndex!,
          ).length;
          const majority = Math.floor(state.nodes.length / 2) + 1;
          if (acks >= majority) {
            target.commitIndex = pkt.matchIndex;
            state.lastPhase = "commit";
            pushEvent(state, `Leader ${target.name} committed log index ${target.commitIndex}`);
          }
        }
      }
      break;
    }
  }
}

function checkSplitBrain(state: RaftClusterState): RaftClusterState {
  const leadersByTerm = new Map<number, number>();
  for (const n of state.nodes) {
    if (n.alive && n.role === "Leader") {
      leadersByTerm.set(n.term, (leadersByTerm.get(n.term) ?? 0) + 1);
    }
  }
  const dualNow = Array.from(leadersByTerm.values()).some((count) => count > 1);
  if (dualNow && !state.splitBrainDetected) {
    pushEvent(state, "CRITICAL: Split-brain! Multiple Leaders elected in the same term");
  }
  state.splitBrainDetected = state.splitBrainDetected || dualNow;
  return state;
}
