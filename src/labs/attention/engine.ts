export type AttentionPhase = "project" | "scores" | "softmax" | "output";

export interface AttentionConfig {
  tokens: string[];
  dk: number;
  temperature: number;
  causalMask: boolean;
  dropScaleBug: boolean;
  scaleOverride?: number;
}

export interface AttentionResult {
  tokens: string[];
  queries: number[][];
  keys: number[][];
  values: number[][];
  rawScores: number[][];
  scaledScores: number[][];
  weights: number[][];
  outputs: number[][];
  rowEntropies: number[];
  meanEntropy: number;
  maxJacobian: number;
  scaleFactor: number;
}

export const ATTENTION_PRESETS: Record<string, string[]> = {
  "Pronoun Link": ["The", "cat", "sat", "until", "it", "slept"],
  "Agent Tool Call": ["read", "config", "then", "fix", "bug", "safely"],
  "SQL Query": ["SELECT", "email", "FROM", "users", "WHERE", "active"],
};

function hashSeed(str: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

/** Generates deterministic, semantically clustered embedding vectors of length `dk`. */
function embedToken(token: string, pos: number, dk: number, roleSalt: number): number[] {
  const lower = token.toLowerCase();
  // Group related tokens slightly so attention weights form meaningful patterns
  const semanticCluster =
    ["it", "cat", "users", "bug", "config"].includes(lower)
      ? 1.0
      : ["sat", "slept", "fix", "read", "select"].includes(lower)
        ? -1.0
        : 0.2;

  const vec: number[] = [];
  for (let d = 0; d < dk; d++) {
    const base = (hashSeed(lower, d * 31 + roleSalt) - 0.5) * 2.2;
    const posEnc = d % 2 === 0 ? Math.sin(pos / (d + 1)) : Math.cos(pos / (d + 1));
    const clusterTerm = d === 0 ? semanticCluster * 0.9 : 0;
    vec.push(Number((base + 0.35 * posEnc + clusterTerm).toFixed(3)));
  }
  return vec;
}

function dot(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += a[i] * b[i];
  }
  return sum;
}

function softmaxRow(row: number[], temperature: number, maskAfter: number | null): number[] {
  const valid = row.map((v, idx) => (maskAfter !== null && idx > maskAfter ? -Infinity : v / temperature));
  const maxVal = Math.max(...valid.filter((v) => Number.isFinite(v)));
  const exps = valid.map((v) => (Number.isFinite(v) ? Math.exp(Math.min(60, v - maxVal)) : 0));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

export function runSelfAttention(config: AttentionConfig): AttentionResult {
  const tokens = config.tokens.slice(0, 8);
  const dk = Math.max(2, Math.min(128, config.dk));
  const temp = Math.max(0.1, config.temperature);
  const scaleFactor =
    typeof config.scaleOverride === "number" && Number.isFinite(config.scaleOverride)
      ? config.scaleOverride
      : config.dropScaleBug
        ? 1
        : 1 / Math.sqrt(dk);

  const queries = tokens.map((t, i) => embedToken(t, i, dk, 11));
  const keys = tokens.map((t, i) => embedToken(t, i, dk, 17));
  const values = tokens.map((t, i) => embedToken(t, i, Math.min(6, dk), 97));

  const rawScores = queries.map((q) => keys.map((k) => dot(q, k)));
  const scaledScores = rawScores.map((row) => row.map((s) => s * scaleFactor));
  const weights = scaledScores.map((row, qIdx) =>
    softmaxRow(row, temp, config.causalMask ? qIdx : null),
  );

  const vDim = values[0]?.length ?? 0;
  const outputs = weights.map((wRow) => {
    const out = new Array<number>(vDim).fill(0);
    for (let j = 0; j < values.length; j++) {
      for (let d = 0; d < vDim; d++) {
        out[d] += wRow[j] * values[j][d];
      }
    }
    return out;
  });

  const rowEntropies = weights.map((wRow) => {
    let h = 0;
    for (const p of wRow) {
      if (p > 1e-9) {
        h -= p * Math.log2(p);
      }
    }
    return h;
  });

  // Skip index 0 when causalMask is active (index 0 only has 1 valid key so entropy is always 0)
  const sampleEntropies =
    config.causalMask && rowEntropies.length > 1 ? rowEntropies.slice(1) : rowEntropies;
  const meanEntropy =
    sampleEntropies.reduce((a, b) => a + b, 0) / Math.max(1, sampleEntropies.length);

  // Softmax Jacobian sensitivity: d(p_i)/d(z_i) = p_i * (1 - p_i). Peaks at 0.25, vanishes near 0 when saturated.
  const sampleRows = config.causalMask && weights.length > 1 ? weights.slice(1) : weights;
  let maxJacobian = 0;
  for (const row of sampleRows) {
    for (const p of row) {
      maxJacobian = Math.max(maxJacobian, p * (1 - p));
    }
  }

  return {
    tokens,
    queries,
    keys,
    values,
    rawScores,
    scaledScores,
    weights,
    outputs,
    rowEntropies,
    meanEntropy,
    maxJacobian,
    scaleFactor,
  };
}
