import type { KvPhase } from "./engine";

export const KVCACHE_REFERENCE_SOURCE = `// BPE Merging + Autoregressive KV-Cache Decode (0 deps)
export function mergeMostFrequentPair(tokens: string[]): string[] {
  const counts = new Map<string, number>();
  for (let i = 0; i < tokens.length - 1; i++) {
    const pair = tokens[i] + "\\0" + tokens[i + 1];
    counts.set(pair, (counts.get(pair) ?? 0) + 1);
  }
  const [best] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (!best || best[1] < 2) return tokens;
  const [a, b] = best[0].split("\\0");
  return replacePair(tokens, a, b);
}

export function decodeStepWithCache(
  tokenVec: number[],
  cache: { K: number[][]; V: number[][] },
): number[] {
  // Assign monotonic sequence position before RoPE / caching
  const pos = cache.K.length;
  const k = applyPositionEncoding(projectK(tokenVec), pos);
  const v = projectV(tokenVec);

  // Append once -> O(N) per token instead of O(N^2) recompute
  cache.K.push(k);
  cache.V.push(v);

  const q = applyPositionEncoding(projectQ(tokenVec), pos);
  return attendSingleQuery(q, cache.K, cache.V);
}`;

export const KVCACHE_PHASE_LINES: Record<KvPhase, { label: string; lines: number[] }> = {
  tokenize: { label: "Step 1 · BPE Subword Merges", lines: [2, 3, 4, 5, 6, 8, 9, 11] },
  prefill: { label: "Step 2 · Sequence Position Offset", lines: [18, 19, 20, 21] },
  cache: { label: "Step 3 · Append K/V Cache Slots", lines: [24, 25] },
  decode: { label: "Step 4 · Single-Query Attention O(N)", lines: [27, 28] },
};
