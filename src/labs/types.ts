export type EpisodeId =
  | "attention"
  | "kvcache"
  | "hnsw"
  | "btree"
  | "git"
  | "raft"
  | "tcp"
  | "gc"
  | "vdom";

export type EpisodeCategory = "All" | "AI & ML" | "Databases" | "Systems & Net" | "DevTools & UI";

export interface EpisodeMeta {
  id: EpisodeId;
  number: string;
  title: string;
  subtitle: string;
  category: Exclude<EpisodeCategory, "All">;
  linesOfCode: number;
  tags: string[];
}

export interface GuidedStep {
  title: string;
  explanation: string;
  actionLabel: string;
}

export interface BreakFixState {
  broken: boolean;
  title: string;
  symptom: string;
  hint: string;
  brokenLine: number;
  brokenCode: string;
  fixedCode: string;
  passed: boolean;
  metricLabel: string;
}
