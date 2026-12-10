import type { HnswPhase } from "./engine";

export const HNSW_REFERENCE_SOURCE = `// Hierarchical Navigable Small World (HNSW) Search (0 deps)
export function searchHnsw(query: Vec, entry: Node, efSearch: number): Node {
  let curr = entry;

  // 1. Greedy descent on sparse upper layers (Layer 2 -> 1)
  for (let layer = maxLayer; layer >= 1; layer--) {
    let improved = true;
    while (improved) {
      improved = false;
      for (const neighbor of curr.links[layer]) {
        if (dist(neighbor, query) < dist(curr, query)) {
          curr = neighbor;
          improved = true;
        }
      }
    }
  }

  // 2. Beam search of width efSearch on dense Layer 0
  const beam = Math.max(1, efSearch);
  const visited = new Set([curr]);
  const candidates = [curr];
  const best = [curr];

  while (candidates.length > 0) {
    const next = popClosest(candidates, query);
    if (best.length >= beam && dist(next, query) > dist(best[beam - 1], query)) break;
    for (const n of next.links[0]) {
      if (visited.has(n)) continue;
      visited.add(n);
      if (best.length < beam || dist(n, query) < dist(best[best.length - 1], query)) {
        candidates.push(n);
        insertSorted(best, n, query, beam);
      }
    }
  }
  return best[0];
}`;

export const HNSW_PHASE_LINES: Record<HnswPhase, { label: string; lines: number[] }> = {
  topLayer: { label: "Step 1 · Sparse Highway Layer 2", lines: [6, 7, 8, 9, 10] },
  descend: { label: "Step 2 · Greedy Descent to Layer 0", lines: [11, 12, 13] },
  beam: { label: "Step 3 · Layer 0 Beam (efSearch)", lines: [20, 25, 26, 27, 28, 31, 32] },
  result: { label: "Step 4 · Nearest Vector Found", lines: [37] },
};
