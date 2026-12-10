export type BTreePhase = "search" | "insertLeaf" | "splitChild" | "splitRoot";

export interface BTreeNode {
  pageId: number;
  keys: number[];
  children: BTreeNode[];
  leaf: boolean;
}

export interface BTreeValidation {
  valid: boolean;
  issues: string[];
  leafDepths: number[];
  totalKeys: number;
  pageCount: number;
}

export interface SearchTrace {
  target: number;
  found: boolean;
  visitedPages: number[];
}

export class BTreeEngine {
  public root: BTreeNode;
  public readonly maxKeys: number;
  public readonly dropMedianBug: boolean;
  public lastPhase: BTreePhase = "insertLeaf";
  public lastTouchedPages: number[] = [];
  private nextPageId = 1;
  private insertedKeys: number[] = [];

  constructor(maxKeys = 3, dropMedianBug = false) {
    this.maxKeys = Math.max(2, maxKeys);
    this.dropMedianBug = dropMedianBug;
    this.root = this.allocNode(true);
  }

  private allocNode(leaf: boolean): BTreeNode {
    return {
      pageId: this.nextPageId++,
      keys: [],
      children: [],
      leaf,
    };
  }

  public clone(): BTreeEngine {
    const copy = new BTreeEngine(this.maxKeys, this.dropMedianBug);
    copy.root = structuredClone(this.root);
    copy.nextPageId = this.nextPageId;
    copy.lastPhase = this.lastPhase;
    copy.lastTouchedPages = [...this.lastTouchedPages];
    copy.insertedKeys = [...this.insertedKeys];
    return copy;
  }

  public insert(key: number): void {
    if (this.insertedKeys.includes(key)) {
      this.search(key);
      return;
    }
    this.insertedKeys.push(key);
    this.lastTouchedPages = [];

    if (this.root.keys.length >= this.maxKeys) {
      const oldRoot = this.root;
      const newRoot = this.allocNode(false);
      newRoot.children.push(oldRoot);
      this.splitChild(newRoot, 0);
      this.root = newRoot;
      this.lastPhase = "splitRoot";
      this.insertNonFull(this.root, key);
    } else {
      this.insertNonFull(this.root, key);
    }
  }

  private splitChild(parent: BTreeNode, idx: number): void {
    const full = parent.children[idx];
    const mid = Math.floor(full.keys.length / 2);
    const median = full.keys[mid];

    const right = this.allocNode(full.leaf);
    right.keys = full.keys.slice(mid + 1);
    full.keys = full.keys.slice(0, mid);

    if (!full.leaf) {
      right.children = full.children.slice(mid + 1);
      full.children = full.children.slice(0, mid + 1);
    }

    parent.children.splice(idx + 1, 0, right);

    if (this.dropMedianBug) {
      // BUG: forgets to promote `median` up into `parent.keys`!
      // The median key is lost from the index and search cannot route between left & right.
    } else {
      parent.keys.splice(idx, 0, median);
    }

    this.lastPhase = "splitChild";
    this.lastTouchedPages.push(parent.pageId, full.pageId, right.pageId);
  }

  private insertNonFull(node: BTreeNode, key: number): void {
    this.lastTouchedPages.push(node.pageId);

    if (node.leaf) {
      let i = node.keys.length - 1;
      while (i >= 0 && key < node.keys[i]) {
        i--;
      }
      node.keys.splice(i + 1, 0, key);
      if (this.lastPhase !== "splitRoot" && this.lastPhase !== "splitChild") {
        this.lastPhase = "insertLeaf";
      }
      return;
    }

    let i = node.keys.length - 1;
    while (i >= 0 && key < node.keys[i]) {
      i--;
    }
    i++;

    const child = node.children[i];
    if (!child) {
      return;
    }
    if (child.keys.length >= this.maxKeys) {
      this.splitChild(node, i);
      if (i < node.keys.length && key > node.keys[i]) {
        i++;
      }
    }
    const nextChild = node.children[Math.min(i, node.children.length - 1)];
    if (nextChild) {
      this.insertNonFull(nextChild, key);
    }
  }

  public search(target: number): SearchTrace {
    const visitedPages: number[] = [];
    let cur: BTreeNode | undefined = this.root;

    while (cur) {
      visitedPages.push(cur.pageId);
      let i = 0;
      while (i < cur.keys.length && target > cur.keys[i]) {
        i++;
      }
      if (i < cur.keys.length && target === cur.keys[i]) {
        this.lastPhase = "search";
        this.lastTouchedPages = visitedPages;
        return { target, found: true, visitedPages };
      }
      if (cur.leaf) {
        this.lastPhase = "search";
        this.lastTouchedPages = visitedPages;
        return { target, found: false, visitedPages };
      }
      cur = cur.children[i];
    }

    return { target, found: false, visitedPages };
  }

  public allPages(): BTreeNode[] {
    const list: BTreeNode[] = [];
    const queue: BTreeNode[] = [this.root];
    while (queue.length > 0) {
      const n = queue.shift()!;
      list.push(n);
      for (const c of n.children) {
        queue.push(c);
      }
    }
    return list;
  }

  public validate(): BTreeValidation {
    const issues: string[] = [];
    const leafDepths: number[] = [];
    let pageCount = 0;
    let totalKeys = 0;

    const walk = (node: BTreeNode, depth: number) => {
      pageCount++;
      totalKeys += node.keys.length;

      if (node.keys.length > this.maxKeys) {
        issues.push(`Page #${node.pageId} overflowed (${node.keys.length} > ${this.maxKeys})`);
      }
      if (!node.leaf && node.children.length !== node.keys.length + 1) {
        issues.push(
          `Page #${node.pageId} child pointer mismatch (${node.children.length} children for ${node.keys.length} keys)`,
        );
      }
      if (node.leaf) {
        leafDepths.push(depth);
      } else {
        for (const c of node.children) {
          walk(c, depth + 1);
        }
      }
    };

    walk(this.root, 0);

    for (const k of this.insertedKeys) {
      if (!this.searchSilent(this.root, k)) {
        issues.push(`Lost key ${k}: unreachable by B-Tree search`);
      }
    }

    if (new Set(leafDepths).size > 1) {
      issues.push("Unbalanced leaf depths");
    }

    return {
      valid: issues.length === 0,
      issues,
      leafDepths,
      totalKeys,
      pageCount,
    };
  }

  private searchSilent(node: BTreeNode, target: number): boolean {
    let i = 0;
    while (i < node.keys.length && target > node.keys[i]) {
      i++;
    }
    if (i < node.keys.length && target === node.keys[i]) {
      return true;
    }
    if (node.leaf) {
      return false;
    }
    const child = node.children[i];
    return child ? this.searchSilent(child, target) : false;
  }

  public getKeys(): number[] {
    return [...this.insertedKeys];
  }
}

export function buildSeededBTree(maxKeys: number, dropMedianBug: boolean, keys: number[]): BTreeEngine {
  const tree = new BTreeEngine(maxKeys, dropMedianBug);
  for (const k of keys) {
    tree.insert(k);
  }
  return tree;
}
