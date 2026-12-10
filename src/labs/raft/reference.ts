import type { RaftPhase } from "./engine";

export const RAFT_REFERENCE_SOURCE = `// Raft Consensus Core State Machine (zero dependencies)
export function onElectionTimeout(node: Node, peers: Node[]): void {
  node.role = "Candidate";
  node.term += 1;
  node.votedFor = node.id;
  node.votes = new Set([node.id]);
  for (const peer of peers) send(peer, { type: "RequestVote", term: node.term });
}

export function onRequestVote(node: Node, req: VoteReq): boolean {
  if (req.term > node.term) {
    node.term = req.term;
    node.role = "Follower";
    node.votedFor = null;
  }
  const canVote =
    req.term >= node.term &&
    (node.votedFor === null || node.votedFor === req.candidateId);
  if (canVote) {
    node.votedFor = req.candidateId;
    node.electionTimer = 0;
  }
  return canVote;
}

export function onAppendEntries(node: Node, req: AppendReq): boolean {
  if (req.term < node.term) return false;
  node.role = "Follower";
  node.electionTimer = 0;
  node.log = [...req.entries];
  if (req.leaderCommit > node.commitIndex) {
    node.commitIndex = Math.min(req.leaderCommit, node.log.length - 1);
  }
  return true;
}

export function commitIfMajority(leader: Node, peers: Node[]): void {
  const nextIdx = leader.log.length - 1;
  const acks = peers.filter((p) => p.matchIndex >= nextIdx).length + 1;
  if (acks > (peers.length + 1) / 2) {
    leader.commitIndex = nextIdx;
  }
}`;

export const RAFT_PHASE_LINES: Record<RaftPhase, { label: string; lines: number[] }> = {
  election: { label: "Step 1 · Candidate & Term++", lines: [2, 3, 4, 5, 6, 7] },
  vote: { label: "Step 2 · Single-Vote Invariant", lines: [10, 11, 12, 13, 14, 16, 17, 18, 19, 20] },
  replicate: { label: "Step 3 · AppendEntries Sync", lines: [26, 27, 28, 29, 30] },
  commit: { label: "Step 4 · Majority Commit", lines: [37, 38, 39, 40, 41, 42] },
};
