# InsideOut

[![CI](https://github.com/HemantGaikwad06/insideout/actions/workflows/ci.yml/badge.svg)](https://github.com/HemantGaikwad06/insideout/actions/workflows/ci.yml)
[![Deploy Pages](https://github.com/HemantGaikwad06/insideout/actions/workflows/pages.yml/badge.svg)](https://github.com/HemantGaikwad06/insideout/actions/workflows/pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**9 interactive visual simulators + <50-line zero-dependency implementations of modern AI and systems internals.**

### [Try All 9 Labs Live in Browser (No Setup) →](https://hemantgaikwad06.github.io/insideout/)

![InsideOut interactive labs preview](assets/demo.gif)

---

## Every Lab Has Three Synchronized Layers

1. **Live Interactive Simulator:** Edit tokens, move 2D query vectors, insert keys into SQLite disk pages, crash Raft servers, drop TCP packets, or free heap references directly in the browser.
2. **Guided "Aha!" Walkthroughs:** Every episode opens with a 4-step interactive story that sets up each concept, demonstrates a failure, and walks you through fixing it.
3. **Line-Synced Reference Code + Break & Fix Challenges:** Real `<50`-line TypeScript cores with active-line highlights and injectable bugs verified live against system invariants.

---

## 9 Interactive Labs (Click Any Lab to Launch Directly)

| # | Episode | Category | Direct Live Link | Break & Fix Challenge |
| :- | :--- | :--- | :--- | :--- |
| `01` | **Transformer Self-Attention** | AI & ML | [Launch Lab 01](https://hemantgaikwad06.github.io/insideout/#lab=attention) | Unscaled dot-product softmax saturation |
| `02` | **LLM BPE & KV-Cache** | AI & ML | [Launch Lab 02](https://hemantgaikwad06.github.io/insideout/#lab=kvcache) | Positional offset collision (`pos = 0`) |
| `03` | **Vector HNSW Search** | AI & ML | [Launch Lab 03](https://hemantgaikwad06.github.io/insideout/#lab=hnsw) | `efSearch = 1` greedy local-minimum miss |
| `04` | **B-Tree & SQLite Disk Pages** | Databases | [Launch Lab 04](https://hemantgaikwad06.github.io/insideout/#lab=btree) | Dropped median promotion on page split |
| `05` | **Git Object DAG** | DevTools & UI | [Launch Lab 05](https://hemantgaikwad06.github.io/insideout/#lab=git) | Detached HEAD dangling commits |
| `06` | **Raft Consensus** | Systems & Net | [Launch Lab 06](https://hemantgaikwad06.github.io/insideout/#lab=raft) | Double-vote dual-leader split-brain |
| `07` | **TCP Handshake & AIMD** | Systems & Net | [Launch Lab 07](https://hemantgaikwad06.github.io/insideout/#lab=tcp) | Missing multiplicative decrease congestion |
| `08` | **Mark-and-Sweep GC** | Systems & Net | [Launch Lab 08](https://hemantgaikwad06.github.io/insideout/#lab=gc) | Premature sweep live-heap corruption |
| `09` | **VDOM Keyed Diffing** | DevTools & UI | [Launch Lab 09](https://hemantgaikwad06.github.io/insideout/#lab=vdom) | Array-index `key={idx}` state corruption |

---

## Run Locally

```bash
git clone https://github.com/HemantGaikwad06/insideout.git
cd insideout
npm install
npm run dev
```

Run unit tests and production build:

```bash
npm test
npm run build
```

---

## Distribution & Launch Playbook

Want to launch episodes one wave at a time on Show HN, Reddit, and X? See [LAUNCH_PLAYBOOK.md](LAUNCH_PLAYBOOK.md) for deep-linked titles and hooks for each episode.

## Security & Privacy

100% static client-side execution inside your browser tab—no backend, no telemetry, and no network calls. See [SECURITY.md](SECURITY.md).

## Contributing

Want to add Episode `10+` (e.g., *Linux Namespaces*, *SQLite WAL*, *Compiler Pratt Parser*)? Follow [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
