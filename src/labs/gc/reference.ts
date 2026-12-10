import type { GcPhase } from "./engine";

export const GC_REFERENCE_SOURCE = `// Mark-and-Sweep Garbage Collector (0 deps)
export function markFromRoots(roots: HeapObj[]): void {
  const stack = [...roots];
  while (stack.length > 0) {
    const obj = stack.pop()!;
    if (obj.marked) continue;
    obj.marked = true;
    for (const child of obj.refs) {
      stack.push(child);
    }
  }
}

export function sweep(heap: HeapObj[]): number {
  let freed = 0;
  for (const obj of heap) {
    if (!obj.marked) {
      free(obj); // Unreachable (even cyclic islands!)
      freed++;
    } else {
      obj.marked = false; // Reset for next GC cycle
    }
  }
  return freed;
}

export function collectGarbage(roots: HeapObj[], heap: HeapObj[]): number {
  markFromRoots(roots);
  return sweep(heap);
}`;

export const GC_PHASE_LINES: Record<GcPhase, { label: string; lines: number[] }> = {
  roots: { label: "Step 1 · Stack Roots", lines: [2, 3, 27] },
  mark: { label: "Step 2 · DFS Reachability Mark", lines: [4, 5, 6, 7, 8, 9, 28] },
  sweep: { label: "Step 3 · Sweep Unmarked & Cycles", lines: [14, 16, 17, 18, 19, 21, 29] },
  done: { label: "Step 4 · Live Heap Preserved", lines: [24] },
};
