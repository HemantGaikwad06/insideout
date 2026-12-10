import type { AttentionPhase } from "./engine";

export const ATTENTION_REFERENCE_SOURCE = `// Scaled Dot-Product Self-Attention (zero dependencies)
export function selfAttention(
  Q: number[][],
  K: number[][],
  V: number[][],
  dk: number,
  temperature: number,
  causalMask: boolean,
): number[][] {
  const scale = 1 / Math.sqrt(dk);

  return Q.map((q, i) => {
    // 1. Score query against every key token
    const raw = K.map((k) =>
      q.reduce((sum, qVal, d) => sum + qVal * k[d], 0)
    );

    // 2. Stabilize variance by 1 / sqrt(dk)
    const scaled = raw.map((score) => score * scale);

    // 3. Apply causal mask & temperature softmax
    const masked = scaled.map((s, j) =>
      causalMask && j > i ? -Infinity : s / temperature
    );
    const maxLogit = Math.max(...masked.filter(Number.isFinite));
    const exps = masked.map((v) =>
      Number.isFinite(v) ? Math.exp(v - maxLogit) : 0
    );
    const denom = exps.reduce((a, b) => a + b, 0);
    const weights = exps.map((e) => e / denom);

    // 4. Weighted sum over Value vectors
    return V[0].map((_, col) =>
      weights.reduce((acc, w, j) => acc + w * V[j][col], 0)
    );
  });
}`;

export const ATTENTION_PHASE_LINES: Record<AttentionPhase, { label: string; lines: number[] }> = {
  project: { label: "Step 1 · Query / Key / Value", lines: [2, 3, 4, 5, 12] },
  scores: { label: "Step 2 · Dot Product & √d_k", lines: [10, 14, 15, 16, 19] },
  softmax: { label: "Step 3 · Mask & Softmax", lines: [22, 23, 24, 25, 26, 27, 29, 30] },
  output: { label: "Step 4 · Weighted Value Sum", lines: [33, 34, 35] },
};
