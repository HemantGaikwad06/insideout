import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Cpu,
  Database,
  GitBranch,
  Github,
  Layers,
  Link2,
  Network,
  Radar,
  Recycle,
  Sparkles,
  Wifi,
} from "lucide-react";
import { AttentionLab } from "./labs/attention/AttentionLab";
import { BTreeLab } from "./labs/btree/BTreeLab";
import { GcLab } from "./labs/gc/GcLab";
import { GitLab } from "./labs/git/GitLab";
import { HnswLab } from "./labs/hnsw/HnswLab";
import { KvCacheLab } from "./labs/kvcache/KvCacheLab";
import { RaftLab } from "./labs/raft/RaftLab";
import { TcpLab } from "./labs/tcp/TcpLab";
import { VdomLab } from "./labs/vdom/VdomLab";
import type { EpisodeCategory, EpisodeId, EpisodeMeta } from "./labs/types";

const EPISODES: EpisodeMeta[] = [
  {
    id: "attention",
    number: "01",
    title: "Self-Attention",
    subtitle: "Q·Kᵀ / √d_k matrices & softmax entropy",
    category: "AI & ML",
    linesOfCode: 37,
    tags: ["Transformers", "Linear Algebra"],
  },
  {
    id: "kvcache",
    number: "02",
    title: "BPE & KV-Cache",
    subtitle: "Subword merges & O(N) vs O(N²) decode",
    category: "AI & ML",
    linesOfCode: 29,
    tags: ["LLM Inference", "Tokenization"],
  },
  {
    id: "hnsw",
    number: "03",
    title: "Vector HNSW",
    subtitle: "Multi-layer graph ANN & efSearch beam",
    category: "AI & ML",
    linesOfCode: 38,
    tags: ["Vector DB", "Nearest Neighbor"],
  },
  {
    id: "btree",
    number: "04",
    title: "B-Tree Disk Pages",
    subtitle: "Order-M median splits & SQLite pages",
    category: "Databases",
    linesOfCode: 50,
    tags: ["SQLite", "Indexes"],
  },
  {
    id: "git",
    number: "05",
    title: "Git Object DAG",
    subtitle: "Content-hashed blobs, trees & refs",
    category: "DevTools & UI",
    linesOfCode: 27,
    tags: ["Git Internals", "CAS"],
  },
  {
    id: "raft",
    number: "06",
    title: "Raft Consensus",
    subtitle: "5-node elections, RPCs & log commits",
    category: "Systems & Net",
    linesOfCode: 44,
    tags: ["Distributed", "Fault Tolerance"],
  },
  {
    id: "tcp",
    number: "07",
    title: "TCP Handshake & AIMD",
    subtitle: "Slow start, congestion window & backoff",
    category: "Systems & Net",
    linesOfCode: 24,
    tags: ["Networking", "Congestion"],
  },
  {
    id: "gc",
    number: "08",
    title: "Mark-and-Sweep GC",
    subtitle: "Root DFS marking & cyclic garbage",
    category: "Systems & Net",
    linesOfCode: 30,
    tags: ["Runtimes", "Memory"],
  },
  {
    id: "vdom",
    number: "09",
    title: "VDOM Keyed Diffing",
    subtitle: "List reconciliation & DOM state identity",
    category: "DevTools & UI",
    linesOfCode: 22,
    tags: ["React", "Reconciliation"],
  },
];

const CATEGORIES: EpisodeCategory[] = [
  "All",
  "AI & ML",
  "Databases",
  "Systems & Net",
  "DevTools & UI",
];

function readHashEpisode(): EpisodeId {
  const hash = window.location.hash.replace(/^#/, "");
  const params = new URLSearchParams(hash);
  const raw = params.get("lab") as EpisodeId | null;
  return EPISODES.some((e) => e.id === raw) ? raw! : "attention";
}

function loadSolvedSet(): Set<EpisodeId> {
  try {
    const raw = window.localStorage.getItem("insideout:solved");
    if (!raw) return new Set();
    return new Set(JSON.parse(raw) as EpisodeId[]);
  } catch {
    return new Set();
  }
}

export function App() {
  const [activeId, setActiveId] = useState<EpisodeId>(() => readHashEpisode());
  const [category, setCategory] = useState<EpisodeCategory>("All");
  const [solved, setSolved] = useState<Set<EpisodeId>>(() => loadSolvedSet());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    window.location.hash = `lab=${activeId}`;
  }, [activeId]);

  useEffect(() => {
    const onHash = () => setActiveId(readHashEpisode());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const num = Number(e.key);
      if (num >= 1 && num <= EPISODES.length) {
        setActiveId(EPISODES[num - 1].id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const markSolved = (id: EpisodeId) => {
    setSolved((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      try {
        window.localStorage.setItem("insideout:solved", JSON.stringify([...next]));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const visibleEpisodes = useMemo(
    () =>
      category === "All"
        ? EPISODES
        : EPISODES.filter((e) => e.category === category),
    [category],
  );

  const current = EPISODES.find((e) => e.id === activeId)!;

  const copyDeepLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}#lab=${activeId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard unavailable
    }
  };

  const iconFor = (id: EpisodeId) => {
    switch (id) {
      case "attention":
        return Cpu;
      case "kvcache":
        return Sparkles;
      case "hnsw":
        return Radar;
      case "btree":
        return Database;
      case "git":
        return GitBranch;
      case "raft":
        return Network;
      case "tcp":
        return Wifi;
      case "gc":
        return Recycle;
      case "vdom":
        return Layers;
    }
  };

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-block">
          <div className="brand-logo">InsideOut</div>
          <span className="brand-sub">
            9 interactive AI &amp; systems labs · live simulators + guided Break &amp; Fix
          </span>
        </div>

        <div className="top-actions">
          <span className="progress-pill">
            Challenges Verified: <strong>{solved.size}/{EPISODES.length}</strong>
          </span>
          <button type="button" className="btn-secondary" onClick={copyDeepLink}>
            {copied ? <Check size={14} /> : <Link2 size={14} />}
            <span>{copied ? "Copied Link" : "Share Lab"}</span>
          </button>
          <a
            className="gh-link"
            href="https://github.com/HemantGaikwad06/insideout"
            target="_blank"
            rel="noreferrer"
          >
            <Github size={16} />
            <span>HemantGaikwad06/insideout</span>
          </a>
        </div>
      </header>

      <div className="filter-bar">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            className={`chip ${category === cat ? "is-selected" : ""}`}
            onClick={() => setCategory(cat)}
          >
            {cat} {cat === "All" ? `(${EPISODES.length})` : ""}
          </button>
        ))}
      </div>

      <nav className="episode-tabs nine-grid" aria-label="Interactive labs">
        {visibleEpisodes.map((ep) => {
          const Icon = iconFor(ep.id);
          const isSolved = solved.has(ep.id);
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
                {isSolved && <span className="solved-dot" title="Break & Fix verified" />}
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

        {activeId === "attention" && <AttentionLab onSolved={() => markSolved("attention")} />}
        {activeId === "kvcache" && <KvCacheLab onSolved={() => markSolved("kvcache")} />}
        {activeId === "hnsw" && <HnswLab onSolved={() => markSolved("hnsw")} />}
        {activeId === "btree" && <BTreeLab onSolved={() => markSolved("btree")} />}
        {activeId === "git" && <GitLab onSolved={() => markSolved("git")} />}
        {activeId === "raft" && <RaftLab onSolved={() => markSolved("raft")} />}
        {activeId === "tcp" && <TcpLab onSolved={() => markSolved("tcp")} />}
        {activeId === "gc" && <GcLab onSolved={() => markSolved("gc")} />}
        {activeId === "vdom" && <VdomLab onSolved={() => markSolved("vdom")} />}
      </main>
    </div>
  );
}
