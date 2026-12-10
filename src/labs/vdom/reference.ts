import type { VdomPhase } from "./engine";

export const VDOM_REFERENCE_SOURCE = `// Keyed Virtual DOM List Reconciliation (0 deps)
export function reconcileChildren(
  prevDomByKey: Map<string, DomNode>,
  nextItems: Item[],
): DomNode[] {
  const result: DomNode[] = [];

  for (let idx = 0; idx < nextItems.length; idx++) {
    const item = nextItems[idx];
    // Stable identity key preserves DOM & input state across reorders
    const key = item.id;

    const reused = prevDomByKey.get(key);
    if (reused) {
      patchProps(reused, item);
      result.push(reused); // Moved/reused with original state intact
    } else {
      result.push(mountNewDomNode(item));
    }
  }
  return result;
}`;

export const VDOM_PHASE_LINES: Record<VdomPhase, { label: string; lines: number[] }> = {
  oldTree: { label: "Step 1 · Existing DOM Map", lines: [2, 3, 4] },
  keyMap: { label: "Step 2 · Extract Stable Key", lines: [10, 11] },
  reconcile: { label: "Step 3 · Reuse vs Mount Node", lines: [13, 14, 15, 16, 17, 18] },
  commit: { label: "Step 4 · Commit Preserved State", lines: [21] },
};
