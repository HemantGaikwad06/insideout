import { describe, expect, it } from "vitest";
import { evalSafeExpr } from "./codePatch";

describe("Safe Break & Fix Expression Evaluator", () => {
  it("evaluates mathematical and boolean fixes accurately", () => {
    expect(evalSafeExpr("const scale = 1 / Math.sqrt(dk);", { dk: 64 })).toBeCloseTo(0.125, 6);
    expect(evalSafeExpr("const scale = dk ** -0.5;", { dk: 64 })).toBeCloseTo(0.125, 6);
    expect(
      evalSafeExpr("const pos = cache.K.length;", { cache: { K: { length: 7 } } }),
    ).toBe(7);
    expect(
      evalSafeExpr("(node.votedFor === null || node.votedFor === req.candidateId);", {
        node: { votedFor: 1 },
        req: { candidateId: 3 },
      }),
    ).toBe(false);
    expect(
      evalSafeExpr("(node.votedFor === null || node.votedFor === req.candidateId);", {
        node: { votedFor: null },
        req: { candidateId: 3 },
      }),
    ).toBe(true);
    expect(evalSafeExpr("const key = item.id;", { item: { id: "t2" }, idx: 0 })).toBe("t2");
  });

  it("rejects global/unknown identifiers to prevent arbitrary code execution", () => {
    expect(() => evalSafeExpr("window.location", {})).toThrow();
    expect(() => evalSafeExpr("fetch('https://evil.test')", {})).toThrow();
  });
});
