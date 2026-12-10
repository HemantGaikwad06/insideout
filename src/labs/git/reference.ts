import type { GitPhase } from "./engine";

export const GIT_REFERENCE_SOURCE = `// Content-Addressed Git Object Store (0 deps)
export function hashObject(type: string, data: string): string {
  return sha1(type + " " + data.length + "\\0" + data);
}

export function commitTree(
  files: Record<string, string>,
  parentHash: string,
  headRef: string | null,
  message: string,
): Commit {
  // 1. Deduplicate unchanged file blobs by content hash
  const treeEntries = Object.entries(files).map(([name, body]) => [
    name,
    storeBlob(hashObject("blob", body), body),
  ]);

  // 2. Hash directory snapshot into an immutable Tree
  const treeHash = storeTree(treeEntries);

  // 3. Link Commit to parent & advance branch pointer
  const commitHash = storeCommit({ treeHash, parentHash, message });
  if (headRef !== null) {
    refs[headRef] = commitHash; // Safe: branch tracks commit
  }
  return commitHash;
}`;

export const GIT_PHASE_LINES: Record<GitPhase, { label: string; lines: number[] }> = {
  blob: { label: "Step 1 · Content-Addressed Blobs", lines: [2, 3, 13, 14, 15] },
  tree: { label: "Step 2 · Immutable Tree Snapshot", lines: [19] },
  commit: { label: "Step 3 · Commit Parent Link", lines: [22] },
  ref: { label: "Step 4 · Branch Ref Advancement", lines: [23, 24, 25] },
};
