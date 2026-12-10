export type HnswPhase = "topLayer" | "descend" | "beam" | "result";

export interface VecPoint {
  id: number;
  label: string;
  x: number;
  y: number;
  maxLayer: number;
}

export interface HnswSearchResult {
  visitedIds: number[];
  pathEdges: { from: number; to: number; layer: number }[];
  bestId: number;
  exactBestId: number;
  distanceEvals: number;
  exactMatch: boolean;
  efUsed: number;
}

export const HNSW_POINTS: VecPoint[] = [
  { id: 0, label: "V0", x: 18, y: 22, maxLayer: 2 },
  { id: 1, label: "V1", x: 42, y: 18, maxLayer: 1 },
  { id: 2, label: "V2", x: 78, y: 24, maxLayer: 2 },
  { id: 3, label: "V3", x: 24, y: 52, maxLayer: 1 },
  { id: 4, label: "V4", x: 52, y: 46, maxLayer: 2 },
  { id: 5, label: "V5", x: 84, y: 50, maxLayer: 1 },
  { id: 6, label: "V6", x: 16, y: 82, maxLayer: 0 },
  { id: 7, label: "V7", x: 46, y: 84, maxLayer: 1 },
  { id: 8, label: "V8", x: 80, y: 80, maxLayer: 2 },
  { id: 9, label: "V9", x: 34, y: 34, maxLayer: 0 },
  { id: 10, label: "V10", x: 64, y: 34, maxLayer: 0 },
  { id: 11, label: "V11", x: 38, y: 66, maxLayer: 0 },
  { id: 12, label: "V12", x: 65, y: 66, maxLayer: 0 },
  { id: 13, label: "V13", x: 54, y: 26, maxLayer: 0 },
  { id: 14, label: "V14", x: 70, y: 55, maxLayer: 0 },
  { id: 15, label: "V15", x: 28, y: 74, maxLayer: 0 },
];

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/** Builds deterministic per-layer k-NN adjacency edges. */
export function buildHnswEdges(): Map<string, number[]> {
  const edges = new Map<string, number[]>();
  for (let layer = 0; layer <= 2; layer++) {
    const nodes = HNSW_POINTS.filter((p) => p.maxLayer >= layer);
    const maxConn = layer === 0 ? 3 : 2;
    for (const u of nodes) {
      const neighbors = nodes
        .filter((v) => v.id !== u.id)
        .sort((a, b) => dist(u, a) - dist(u, b))
        .slice(0, maxConn)
        .map((v) => v.id);
      edges.set(`${layer}:${u.id}`, neighbors);
    }
  }
  return edges;
}

const EDGES = buildHnswEdges();

export function getLayerEdges(layer: number): [number, number][] {
  const pairs: [number, number][] = [];
  const seen = new Set<string>();
  for (const p of HNSW_POINTS.filter((pt) => pt.maxLayer >= layer)) {
    const nbrs = EDGES.get(`${layer}:${p.id}`) ?? [];
    for (const v of nbrs) {
      const key = p.id < v ? `${p.id}-${v}` : `${v}-${p.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        pairs.push([p.id, v]);
      }
    }
  }
  return pairs;
}

export function searchHnsw(
  qx: number,
  qy: number,
  efSearch: number,
  greedyOnlyBug: boolean,
): HnswSearchResult {
  const query = { x: qx, y: qy };
  const ef = greedyOnlyBug ? 1 : Math.max(1, efSearch);
  const visitedAll = new Set<number>();
  const pathEdges: { from: number; to: number; layer: number }[] = [];

  let entryId = 0; // Start at Layer 2 entry V0
  visitedAll.add(entryId);

  // Upper layers: greedy 1-hop descent
  for (let layer = 2; layer >= 1; layer--) {
    let improved = true;
    while (improved) {
      improved = false;
      const nbrs = EDGES.get(`${layer}:${entryId}`) ?? [];
      for (const nid of nbrs) {
        visitedAll.add(nid);
        if (dist(HNSW_POINTS[nid], query) < dist(HNSW_POINTS[entryId], query)) {
          pathEdges.push({ from: entryId, to: nid, layer });
          entryId = nid;
          improved = true;
        }
      }
    }
  }

  // Layer 0: beam search of width `ef`
  const candidates: { id: number; d: number }[] = [
    { id: entryId, d: dist(HNSW_POINTS[entryId], query) },
  ];
  const explored = new Set<number>([entryId]);
  const results = [...candidates];

  while (candidates.length > 0) {
    candidates.sort((a, b) => a.d - b.d);
    const cur = candidates.shift()!;
    const worstRes = results[Math.min(results.length - 1, ef - 1)];
    if (results.length >= ef && cur.d > worstRes.d) {
      break;
    }
    const nbrs = EDGES.get(`0:${cur.id}`) ?? [];
    for (const nid of nbrs) {
      if (explored.has(nid)) continue;
      explored.add(nid);
      visitedAll.add(nid);
      const d = dist(HNSW_POINTS[nid], query);
      if (results.length < ef || d < results[results.length - 1].d) {
        pathEdges.push({ from: cur.id, to: nid, layer: 0 });
        candidates.push({ id: nid, d });
        results.push({ id: nid, d });
        results.sort((a, b) => a.d - b.d);
        if (results.length > ef) results.length = ef;
      }
    }
  }

  const bestId = results[0].id;
  const exactBestId = [...HNSW_POINTS].sort((a, b) => dist(a, query) - dist(b, query))[0].id;

  return {
    visitedIds: Array.from(visitedAll),
    pathEdges,
    bestId,
    exactBestId,
    distanceEvals: visitedAll.size,
    exactMatch: bestId === exactBestId,
    efUsed: ef,
  };
}

export interface HnswBenchmark {
  queries: number;
  recallAt1Pct: number;
  avgEvals: number;
  speedup: number;
}

export function benchmarkHnsw(efSearch: number, greedyOnlyBug: boolean): HnswBenchmark {
  let hits = 0;
  let totalEvals = 0;
  let count = 0;
  for (let x = 15; x <= 85; x += 17) {
    for (let y = 15; y <= 85; y += 17) {
      const r = searchHnsw(x, y, efSearch, greedyOnlyBug);
      if (r.exactMatch) hits++;
      totalEvals += r.distanceEvals;
      count++;
    }
  }
  const avgEvals = totalEvals / Math.max(1, count);
  return {
    queries: count,
    recallAt1Pct: Math.round((hits / Math.max(1, count)) * 100),
    avgEvals: Number(avgEvals.toFixed(1)),
    speedup: Number((HNSW_POINTS.length / Math.max(1, avgEvals)).toFixed(2)),
  };
}
