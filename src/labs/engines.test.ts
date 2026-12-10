import { describe, expect, it } from "vitest";
import { runSelfAttention } from "./attention/engine";
import { buildSeededBTree } from "./btree/engine";
import {
  createInitialHeap,
  runMarkPhase,
  runSweepPhase,
} from "./gc/engine";
import {
  attachBranchToHead,
  commitWorkingTree,
  createGitRepo,
  detachHead,
  findDanglingCommits,
} from "./git/engine";
import { benchmarkHnsw, searchHnsw } from "./hnsw/engine";
import { runBpe, simulateKvDecode } from "./kvcache/engine";
import {
  createRaftCluster,
  stepRaftCluster,
  submitClientWrite,
  toggleNodeAlive,
  triggerConcurrentElection,
} from "./raft/engine";
import { simulateTcpAimd } from "./tcp/engine";
import { reconcileList } from "./vdom/engine";

describe("01 Self-Attention Engine", () => {
  it("normalizes weights and detects entropy collapse when sqrt(dk) scaling is dropped", () => {
    const tokens = ["The", "cat", "sat", "until", "it", "slept"];
    const healthy = runSelfAttention({
      tokens,
      dk: 64,
      temperature: 1.0,
      causalMask: false,
      dropScaleBug: false,
    });
    const broken = runSelfAttention({
      tokens,
      dk: 64,
      temperature: 1.0,
      causalMask: false,
      dropScaleBug: true,
    });
    for (const row of healthy.weights) {
      expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1.0, 5);
    }
    expect(healthy.meanEntropy).toBeGreaterThan(broken.meanEntropy);
    expect(healthy.maxJacobian).toBeGreaterThan(broken.maxJacobian);
  });
});

describe("02 BPE & KV-Cache Engine", () => {
  it("merges frequent BPE pairs and detects positional collisions when offset is dropped", () => {
    const bpe = runBpe("low lower lowest slower", 4);
    expect(bpe.finalTokens.length).toBeLessThan(bpe.initialTokens.length);

    const healthy = simulateKvDecode(4, 6, false);
    const broken = simulateKvDecode(4, 6, true);
    expect(healthy[healthy.length - 1].positionCollisions).toBe(0);
    expect(healthy[healthy.length - 1].cachedOps).toBeLessThan(
      healthy[healthy.length - 1].naiveOps,
    );
    expect(broken[broken.length - 1].positionCollisions).toBeGreaterThan(0);
  });
});

describe("03 Vector HNSW Engine", () => {
  it("achieves exact nearest neighbor with efSearch=5 and traps greedy efSearch=1 at (52, 62)", () => {
    const healthy = searchHnsw(52, 62, 5, false);
    const trapped = searchHnsw(52, 62, 5, true);
    expect(healthy.exactMatch).toBe(true);
    expect(trapped.exactMatch).toBe(false);
    const benchHealthy = benchmarkHnsw(5, false);
    const benchTrapped = benchmarkHnsw(5, true);
    expect(benchHealthy.recallAt1Pct).toBeGreaterThan(benchTrapped.recallAt1Pct);
  });
});

describe("04 B-Tree Engine", () => {
  it("splits pages cleanly, finds all keys, and detects dropped median bug", () => {
    const keys = [10, 20, 5, 6, 12, 30, 7, 17, 25, 40];
    const healthy = buildSeededBTree(3, false, keys);
    expect(healthy.validate().valid).toBe(true);
    for (const k of keys) {
      expect(healthy.search(k).found).toBe(true);
    }
    expect(healthy.search(999).found).toBe(false);

    const broken = buildSeededBTree(3, true, keys);
    expect(broken.validate().valid).toBe(false);
  });
});

describe("05 Git Content-Addressed DAG Engine", () => {
  it("deduplicates unchanged blobs and tracks dangling commits on detached HEAD", () => {
    let repo = createGitRepo();
    const initialBlobs = Object.values(repo.objects).filter((o) => o.type === "blob").length;
    repo.workingFiles["app.ts"] = "export const version = 2;";
    repo = commitWorkingTree(repo, "update app.ts");
    const afterOneEditBlobs = Object.values(repo.objects).filter((o) => o.type === "blob").length;
    expect(afterOneEditBlobs).toBe(initialBlobs + 1); // README.md blob was deduplicated

    repo = detachHead(repo);
    repo.workingFiles["app.ts"] = "export const version = 3;";
    repo = commitWorkingTree(repo, "detached");
    expect(findDanglingCommits(repo).length).toBe(1);

    repo = attachBranchToHead(repo, "rescue");
    expect(findDanglingCommits(repo).length).toBe(0);
  });
});

describe("06 Raft Consensus Engine", () => {
  it("elects a single leader, commits writes, and catches split-brain when double-vote bug is active", () => {
    let cluster = createRaftCluster(false);
    for (let i = 0; i < 20; i++) cluster = stepRaftCluster(cluster);
    expect(cluster.nodes.filter((n) => n.alive && n.role === "Leader").length).toBe(1);

    cluster = submitClientWrite(cluster, "SET k=1");
    for (let i = 0; i < 12; i++) cluster = stepRaftCluster(cluster);
    const leaderAfter = cluster.nodes.find((n) => n.alive && n.role === "Leader")!;
    expect(leaderAfter.commitIndex).toBe(0);

    cluster = toggleNodeAlive(cluster, leaderAfter.id);
    for (let i = 0; i < 30; i++) cluster = stepRaftCluster(cluster);
    expect(cluster.nodes.filter((n) => n.alive && n.role === "Leader").length).toBe(1);

    let broken = createRaftCluster(true);
    broken = triggerConcurrentElection(broken);
    for (let i = 0; i < 8; i++) broken = stepRaftCluster(broken);
    expect(broken.splitBrainDetected).toBe(true);
  });
});

describe("07 TCP AIMD Engine", () => {
  it("bounds queue drops via multiplicative decrease and collapses without backoff", () => {
    const healthy = simulateTcpAimd(16, 20, false);
    const broken = simulateTcpAimd(16, 20, true);
    expect(healthy.totalDropped).toBeLessThanOrEqual(15);
    expect(broken.totalDropped).toBeGreaterThan(healthy.totalDropped);
  });
});

describe("08 Mark-and-Sweep GC Engine", () => {
  it("reclaims unreachable cyclic islands safely and corrupts live objects if mark is skipped", () => {
    const healthy = runSweepPhase(runMarkPhase(createInitialHeap(false)));
    expect(healthy.reclaimedCount).toBe(2);
    expect(healthy.liveObjectsCorrupted).toBe(0);

    const broken = runSweepPhase(runMarkPhase(createInitialHeap(true)));
    expect(broken.liveObjectsCorrupted).toBeGreaterThan(0);
  });
});

describe("09 VDOM Keyed Reconciliation Engine", () => {
  it("preserves component state with stable keys and corrupts state with index keys", () => {
    const prev = [
      { id: "t1", title: "A", draftNote: "noteA" },
      { id: "t2", title: "B", draftNote: "noteB" },
    ];
    const next = [
      { id: "t0", title: "New", draftNote: "note0" },
      ...prev,
    ];
    const healthy = reconcileList(prev, next, false);
    const broken = reconcileList(prev, next, true);
    expect(healthy.stateMismatches).toBe(0);
    expect(broken.stateMismatches).toBeGreaterThan(0);
  });
});
