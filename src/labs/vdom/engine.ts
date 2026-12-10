export type VdomPhase = "oldTree" | "keyMap" | "reconcile" | "commit";

export interface TodoItem {
  id: string;
  title: string;
  draftNote: string;
}

export interface ReconcileRow {
  index: number;
  domKey: string;
  renderedTitle: string;
  boundDraftNote: string;
  expectedDraftNote: string;
  op: "REUSE" | "CREATE" | "MOVE";
  corrupted: boolean;
}

export interface ReconcileResult {
  rows: ReconcileRow[];
  domCreates: number;
  domMoves: number;
  stateMismatches: number;
}

export function reconcileList(
  prevItems: TodoItem[],
  nextItems: TodoItem[],
  useIndexKeyBug: boolean,
): ReconcileResult {
  // Simulate persisted DOM node internal state (keyed by whatever React key was used!)
  const domStateByKey = new Map<string, { draftNote: string; prevIdx: number }>();
  prevItems.forEach((item, idx) => {
    const k = useIndexKeyBug ? String(idx) : item.id;
    domStateByKey.set(k, { draftNote: item.draftNote, prevIdx: idx });
  });

  let domCreates = 0;
  let domMoves = 0;
  let stateMismatches = 0;

  const rows: ReconcileRow[] = nextItems.map((item, idx) => {
    const domKey = useIndexKeyBug ? String(idx) : item.id;
    const existing = domStateByKey.get(domKey);

    let op: "REUSE" | "CREATE" | "MOVE";
    let boundDraftNote: string;

    if (!existing) {
      op = "CREATE";
      domCreates++;
      boundDraftNote = item.draftNote;
    } else {
      boundDraftNote = existing.draftNote;
      if (existing.prevIdx !== idx) {
        op = "MOVE";
        domMoves++;
      } else {
        op = "REUSE";
      }
    }

    const corrupted = boundDraftNote !== item.draftNote;
    if (corrupted) stateMismatches++;

    return {
      index: idx,
      domKey,
      renderedTitle: item.title,
      boundDraftNote,
      expectedDraftNote: item.draftNote,
      op,
      corrupted,
    };
  });

  return { rows, domCreates, domMoves, stateMismatches };
}
