export type GitPhase = "blob" | "tree" | "commit" | "ref";

export interface GitObject {
  hash: string;
  type: "blob" | "tree" | "commit";
  summary: string;
  parents?: string[];
  treeHash?: string;
  entries?: Record<string, string>;
}

export interface GitRepoState {
  workingFiles: Record<string, string>;
  objects: Record<string, GitObject>;
  branches: Record<string, string>;
  headRef: string | null; // branch name when attached, null when detached
  headCommit: string;
  lastPhase: GitPhase;
}

export function shortHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ (c + i), 2654435761);
  }
  return ((h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0")).slice(0, 7);
}

export function createGitRepo(): GitRepoState {
  const initialFiles = {
    "app.ts": "export const version = 1;",
    "README.md": "# InsideOut Demo",
  };
  const objects: Record<string, GitObject> = {};
  const treeEntries: Record<string, string> = {};

  for (const [name, content] of Object.entries(initialFiles)) {
    const bh = shortHash(`blob:${content}`);
    objects[bh] = { hash: bh, type: "blob", summary: `"${content}"` };
    treeEntries[name] = bh;
  }
  const th = shortHash(`tree:${JSON.stringify(treeEntries)}`);
  objects[th] = {
    hash: th,
    type: "tree",
    summary: Object.entries(treeEntries).map(([k, v]) => `${k}->${v}`).join(", "),
    entries: treeEntries,
  };
  const ch = shortHash(`commit:${th}:init`);
  objects[ch] = {
    hash: ch,
    type: "commit",
    summary: "init repo",
    parents: [],
    treeHash: th,
  };

  return {
    workingFiles: initialFiles,
    objects,
    branches: { main: ch },
    headRef: "main",
    headCommit: ch,
    lastPhase: "commit",
  };
}

export function commitWorkingTree(state: GitRepoState, message: string): GitRepoState {
  const next = structuredClone(state);
  const treeEntries: Record<string, string> = {};

  for (const [name, content] of Object.entries(next.workingFiles)) {
    const bh = shortHash(`blob:${content}`);
    if (!next.objects[bh]) {
      next.objects[bh] = { hash: bh, type: "blob", summary: `"${content}"` };
    }
    treeEntries[name] = bh;
  }
  const th = shortHash(`tree:${JSON.stringify(treeEntries)}`);
  if (!next.objects[th]) {
    next.objects[th] = {
      hash: th,
      type: "tree",
      summary: Object.entries(treeEntries).map(([k, v]) => `${k}->${v}`).join(", "),
      entries: treeEntries,
    };
  }
  const ch = shortHash(`commit:${th}:${next.headCommit}:${message}`);
  next.objects[ch] = {
    hash: ch,
    type: "commit",
    summary: message,
    parents: [next.headCommit],
    treeHash: th,
  };
  next.headCommit = ch;
  if (next.headRef) {
    next.branches[next.headRef] = ch;
  }
  next.lastPhase = "commit";
  return next;
}

export function detachHead(state: GitRepoState): GitRepoState {
  const next = structuredClone(state);
  next.headRef = null;
  next.lastPhase = "ref";
  return next;
}

export function attachBranchToHead(state: GitRepoState, branchName: string): GitRepoState {
  const next = structuredClone(state);
  next.branches[branchName] = next.headCommit;
  next.headRef = branchName;
  next.lastPhase = "ref";
  return next;
}

export function findDanglingCommits(state: GitRepoState): string[] {
  const reachable = new Set<string>();
  const stack = Object.values(state.branches);
  while (stack.length > 0) {
    const h = stack.pop()!;
    if (reachable.has(h)) continue;
    reachable.add(h);
    const obj = state.objects[h];
    if (obj?.parents) {
      stack.push(...obj.parents);
    }
  }
  return Object.values(state.objects)
    .filter((o) => o.type === "commit" && !reachable.has(o.hash))
    .map((o) => o.hash);
}
