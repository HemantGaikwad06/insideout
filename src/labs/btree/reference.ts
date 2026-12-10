import type { BTreePhase } from "./engine";

export const BTREE_REFERENCE_SOURCE = `// Disk-Paged B-Tree Index (zero dependencies)
export function search(node: Page, key: number): boolean {
  let i = 0;
  while (i < node.keys.length && key > node.keys[i]) i++;
  if (i < node.keys.length && key === node.keys[i]) return true;
  if (node.leaf) return false;
  return search(node.children[i], key);
}

export function splitChild(parent: Page, idx: number): void {
  const full = parent.children[idx];
  const mid = Math.floor(full.keys.length / 2);
  const median = full.keys[mid];
  const right = allocPage(full.leaf);

  right.keys = full.keys.slice(mid + 1);
  full.keys = full.keys.slice(0, mid);
  if (!full.leaf) {
    right.children = full.children.slice(mid + 1);
    full.children = full.children.slice(0, mid + 1);
  }

  parent.children.splice(idx + 1, 0, right);
  parent.keys.splice(idx, 0, median);
}

export function insert(root: Page, key: number, maxKeys: number): Page {
  if (root.keys.length >= maxKeys) {
    const newRoot = allocPage(false);
    newRoot.children.push(root);
    splitChild(newRoot, 0);
    insertNonFull(newRoot, key, maxKeys);
    return newRoot;
  }
  insertNonFull(root, key, maxKeys);
  return root;
}

function insertNonFull(node: Page, key: number, maxKeys: number): void {
  if (node.leaf) {
    const idx = node.keys.findIndex((k) => key < k);
    node.keys.splice(idx === -1 ? node.keys.length : idx, 0, key);
    return;
  }
  let i = node.keys.findLastIndex((k) => key > k) + 1;
  if (node.children[i].keys.length >= maxKeys) {
    splitChild(node, i);
    if (key > node.keys[i]) i++;
  }
  insertNonFull(node.children[i], key, maxKeys);
}`;

export const BTREE_PHASE_LINES: Record<BTreePhase, { label: string; lines: number[] }> = {
  search: { label: "Search · Page Descent", lines: [2, 3, 4, 5, 6, 7] },
  insertLeaf: { label: "Insert · Leaf Page", lines: [39, 40, 41, 42, 43] },
  splitChild: { label: "Split · Promote Median", lines: [10, 11, 12, 13, 16, 17, 23, 24] },
  splitRoot: { label: "Split Root · Grow Height", lines: [28, 29, 30, 31, 32, 33] },
};
