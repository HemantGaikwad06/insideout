import { useState } from "react";
import { Cpu, Database, Network, Github } from "lucide-react";
import { AttentionLab } from "./labs/attention/AttentionLab";
import { BTreeLab } from "./labs/btree/BTreeLab";
import { RaftLab } from "./labs/raft/RaftLab";
import type { EpisodeId, EpisodeMeta } from "./labs/types";

const EPISODES: EpisodeMeta[] = [
  {
    id: "attention",
    number: "01",
    title: "Transformer Self-Attention",
    subtitle: "Live Q·Kᵀ / √d_k matrices, causal masking, and softmax entropy",
    linesOfCode: 37,
    tags: ["AI Internals", "Linear Algebra"],
  },
  {
    id: "btree",
    number: "02",
    title: "B-Tree & SQLite Disk Pages",
    subtitle: "Order-M inserts, median page splits, and slotted disk-page search",
    linesOfCode: 50,
    tags: ["Databases", "Storage"],
  },
  {
    id: "raft",
    number: "03",
    title: "Raft Distributed Consensus",
    subtitle: "5-node leader election, RPC packets, crashes, and log replication",
    linesOfCode: 44,
    tags: ["Distributed Systems", "Fault Tolerance"],
  },
];

export function App() {
  const [activeId, setActiveId] = useState<EpisodeId>("attention");
  const current = EPISODES.find((e) => e.id === activeId)!;

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-block">
          <div className="brand-logo">InsideOut</div>
          <span className="brand-sub">
            Interactive visualizers + &lt;50-line zero-dependency implementations
          </span>
        </div>

        <a
          className="gh-link"
          href="https://github.com/HemantGaikwad06/insideout"
          target="_blank"
          rel="noreferrer"
        >
          <Github size={16} />
          <span>HemantGaikwad06/insideout</span>
        </a>
      </header>

      <nav className="episode-tabs" aria-label="Interactive labs">
        {EPISODES.map((ep) => {
          const Icon =
            ep.id === "attention" ? Cpu : ep.id === "btree" ? Database : Network;
          return (
            <button
              key={ep.id}
              type="button"
              className={`ep-tab ${activeId === ep.id ? "is-active" : ""}`}
              onClick={() => setActiveId(ep.id)}
            >
              <div className="ep-tab-top">
                <span className="ep-num">{ep.number}</span>
                <Icon size={15} />
                <span className="ep-title">{ep.title}</span>
              </div>
              <span className="ep-sub">{ep.subtitle}</span>
            </button>
          );
        })}
      </nav>

      <main className="lab-main">
        <div className="lab-banner">
          <div>
            <h1>
              {current.number} · {current.title}
            </h1>
            <p>{current.subtitle}</p>
          </div>
          <div className="tag-row">
            {current.tags.map((t) => (
              <span key={t} className="tag-pill">
                {t}
              </span>
            ))}
            <span className="tag-pill accent">{current.linesOfCode} LOC core</span>
          </div>
        </div>

        {activeId === "attention" && <AttentionLab />}
        {activeId === "btree" && <BTreeLab />}
        {activeId === "raft" && <RaftLab />}
      </main>
    </div>
  );
}
