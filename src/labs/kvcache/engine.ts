export type KvPhase = "tokenize" | "prefill" | "decode" | "cache";

export interface BpeMergeStep {
  pair: string;
  merged: string;
  tokensAfter: string[];
}

export interface BpeResult {
  initialTokens: string[];
  finalTokens: string[];
  merges: BpeMergeStep[];
}

export interface KvStepMetric {
  step: number;
  token: string;
  naiveOps: number;
  cachedOps: number;
  cachedSlots: { pos: number; token: string }[];
  positionCollisions: number;
}

export function runBpe(text: string, maxMerges: number): BpeResult {
  const chars = Array.from(text || "low lower lowest");
  let tokens = chars.map((c) => (c === " " ? "▁" : c));
  const initialTokens = [...tokens];
  const merges: BpeMergeStep[] = [];

  for (let m = 0; m < maxMerges; m++) {
    const counts = new Map<string, number>();
    for (let i = 0; i < tokens.length - 1; i++) {
      if (tokens[i] === "▁" || tokens[i + 1] === "▁") continue;
      const pair = `${tokens[i]}\u0000${tokens[i + 1]}`;
      counts.set(pair, (counts.get(pair) ?? 0) + 1);
    }
    let bestPair: string | null = null;
    let bestCount = 1;
    for (const [pair, count] of counts) {
      if (count > bestCount) {
        bestCount = count;
        bestPair = pair;
      }
    }
    if (!bestPair) break;

    const [a, b] = bestPair.split("\u0000");
    const merged = a + b;
    const next: string[] = [];
    for (let i = 0; i < tokens.length; i++) {
      if (i < tokens.length - 1 && tokens[i] === a && tokens[i + 1] === b) {
        next.push(merged);
        i++;
      } else {
        next.push(tokens[i]);
      }
    }
    tokens = next;
    merges.push({ pair: `${a} + ${b}`, merged, tokensAfter: [...tokens] });
  }

  return { initialTokens, finalTokens: tokens, merges };
}

export function simulateKvDecode(
  promptLen: number,
  generatedCount: number,
  dropPosOffsetBug: boolean,
  posExpr?: (cacheLen: number) => number,
): KvStepMetric[] {
  const sampleOut = ["async", "fn", "undo", "(", "id", ")", "{", "ok", "}", ";", "!", "."];
  const steps: KvStepMetric[] = [];
  let naiveTotal = 0;
  let cachedTotal = 0;
  const slots: { pos: number; token: string }[] = [];

  for (let i = 0; i < promptLen; i++) {
    slots.push({ pos: i, token: `p${i}` });
  }

  for (let g = 1; g <= generatedCount; g++) {
    const totalLen = promptLen + g;
    naiveTotal += totalLen * totalLen;
    cachedTotal += totalLen; // only 1 new query attends to `totalLen` cached K/V slots
    const pos = posExpr ? posExpr(slots.length) : dropPosOffsetBug ? 0 : slots.length;
    const tok = sampleOut[(g - 1) % sampleOut.length];
    slots.push({ pos, token: tok });

    const seenPos = new Set<number>();
    let collisions = 0;
    for (const s of slots) {
      if (seenPos.has(s.pos)) collisions++;
      seenPos.add(s.pos);
    }

    steps.push({
      step: g,
      token: tok,
      naiveOps: naiveTotal,
      cachedOps: cachedTotal,
      cachedSlots: [...slots],
      positionCollisions: collisions,
    });
  }

  return steps;
}
