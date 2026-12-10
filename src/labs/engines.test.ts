import { describe, expect, it } from "vitest";
import { runSelfAttention } from "./attention/engine";
import { buildSeededBTree } from "./btree/engine";
import {
  createRaftCluster,
  stepRaftCluster,
  submitClientWrite,
  toggleNodeAlive,
  triggerConcurrentElection,
} from "./raft/engine";

describe("Self-Attention Engine", () => {
  it("keeps row weights normalized and preserves higher entropy with 1/sqrt(dk) scaling", () => {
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
      const sum = row.reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1.0, 5);
    }
    expect(healthy.meanEntropy).toBeGreaterThan(broken.meanEntropy);
    expect(healthy.meanEntropy).toBeGreaterThan(0.5);
  });
});

describe("B-Tree Engine", () => {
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

describe("Raft Consensus Engine", () => {
  it("elects a single leader, commits writes, and catches split-brain when double-vote bug is active", () => {
    let cluster = createRaftCluster(false);
    for (let i = 0; i < 20; i++) {
      cluster = stepRaftCluster(cluster);
    }
    const leaders = cluster.nodes.filter((n) => n.alive && n.role === "Leader");
    expect(leaders.length).toBe(1);
    expect(cluster.splitBrainDetected).toBe(false);

    cluster = submitClientWrite(cluster, "SET k=1");
    for (let i = 0; i < 12; i++) {
      cluster = stepRaftCluster(cluster);
    }
    const leaderAfter = cluster.nodes.find((n) => n.alive && n.role === "Leader")!;
    expect(leaderAfter.commitIndex).toBe(0);

    // Crash leader and ensure cluster recovers a new single leader
    cluster = toggleNodeAlive(cluster, leaderAfter.id);
    for (let i = 0; i < 30; i++) {
      cluster = stepRaftCluster(cluster);
    }
    const newLeaders = cluster.nodes.filter((n) => n.alive && n.role === "Leader");
    expect(newLeaders.length).toBe(1);

    // Inject double-vote bug and trigger concurrent election -> split brain detected
    let broken = createRaftCluster(true);
    broken = triggerConcurrentElection(broken);
    for (let i = 0; i < 8; i++) {
      broken = stepRaftCluster(broken);
    }
    expect(broken.splitBrainDetected).toBe(true);
  });
});
