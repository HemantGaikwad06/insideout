export type EpisodeId = "attention" | "btree" | "raft";

export interface EpisodeMeta {
  id: EpisodeId;
  number: string;
  title: string;
  subtitle: string;
  linesOfCode: number;
  tags: string[];
}

export interface CodeLine {
  line: number;
  text: string;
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
