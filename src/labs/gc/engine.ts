export type GcPhase = "roots" | "mark" | "sweep" | "done";

export interface HeapObj {
  id: string;
  label: string;
  refs: string[];
  marked: boolean;
  freed: boolean;
  x: number;
  y: number;
}

export interface HeapState {
  roots: string[];
  objects: Record<string, HeapObj>;
  skipMarkBug: boolean;
  lastPhase: GcPhase;
  liveObjectsCorrupted: number;
  reclaimedCount: number;
}

export function createInitialHeap(skipMarkBug = false): HeapState {
  return {
    roots: ["A", "B"],
    objects: {
      A: { id: "A", label: "UserSession", refs: ["C"], marked: false, freed: false, x: 140, y: 120 },
      B: { id: "B", label: "RequestCtx", refs: ["D"], marked: false, freed: false, x: 350, y: 120 },
      C: { id: "C", label: "CacheEntry", refs: [], marked: false, freed: false, x: 110, y: 265 },
      D: { id: "D", label: "SqlRow[]", refs: ["C"], marked: false, freed: false, x: 340, y: 265 },
      E: { id: "E", label: "OrphanNode1", refs: ["F"], marked: false, freed: false, x: 245, y: 215 },
      F: { id: "F", label: "OrphanNode2", refs: ["E"], marked: false, freed: false, x: 245, y: 330 },
    },
    skipMarkBug,
    lastPhase: "roots",
    liveObjectsCorrupted: 0,
    reclaimedCount: 0,
  };
}

export function toggleRootRef(state: HeapState, objId: string): HeapState {
  const next = structuredClone(state);
  if (next.roots.includes(objId)) {
    next.roots = next.roots.filter((r) => r !== objId);
  } else {
    next.roots.push(objId);
  }
  next.lastPhase = "roots";
  return next;
}

export function computeReachableFromRoots(state: HeapState): Set<string> {
  const reachable = new Set<string>();
  const stack = [...state.roots];
  while (stack.length > 0) {
    const id = stack.pop()!;
    const obj = state.objects[id];
    if (!obj || obj.freed || reachable.has(id)) continue;
    reachable.add(id);
    stack.push(...obj.refs);
  }
  return reachable;
}

export function runMarkPhase(state: HeapState): HeapState {
  const next = structuredClone(state);
  for (const obj of Object.values(next.objects)) {
    obj.marked = false;
  }

  if (!next.skipMarkBug) {
    const stack = [...next.roots];
    while (stack.length > 0) {
      const id = stack.pop()!;
      const obj = next.objects[id];
      if (!obj || obj.freed || obj.marked) continue;
      obj.marked = true;
      stack.push(...obj.refs);
    }
  }
  next.lastPhase = "mark";
  return next;
}

export function runSweepPhase(state: HeapState): HeapState {
  const trueReachable = computeReachableFromRoots(state);
  const next = structuredClone(state);
  let reclaimed = 0;
  let corrupted = 0;

  for (const obj of Object.values(next.objects)) {
    if (!obj.freed && !obj.marked) {
      obj.freed = true;
      reclaimed++;
      if (trueReachable.has(obj.id)) {
        corrupted++;
      }
    }
    obj.marked = false;
  }

  next.reclaimedCount += reclaimed;
  next.liveObjectsCorrupted += corrupted;
  next.lastPhase = "sweep";
  return next;
}
