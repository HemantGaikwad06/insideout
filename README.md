# InsideOut

[![CI](https://github.com/HemantGaikwad06/insideout/actions/workflows/ci.yml/badge.svg)](https://github.com/HemantGaikwad06/insideout/actions/workflows/ci.yml)
[![Deploy Pages](https://github.com/HemantGaikwad06/insideout/actions/workflows/pages.yml/badge.svg)](https://github.com/HemantGaikwad06/insideout/actions/workflows/pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Interactive visual simulators + <50-line zero-dependency implementations of modern AI and systems internals.**

### [Try Live in Browser (No Setup Required) →](https://hemantgaikwad06.github.io/insideout/)

![InsideOut interactive labs preview](assets/demo.gif)

---

## Why InsideOut?

Every lab pairs **three synchronized layers** running real algorithms live in your browser:

1. **Interactive Simulator:** Edit tokens, adjust `d_k` / temperature, insert keys into disk-paged B-Trees, or crash nodes and drop packets in a 5-node Raft cluster.
2. **Line-Synced Reference Code:** Clean `<50`-line TypeScript core with zero external dependencies—stepping through execution highlights the exact active lines.
3. **Break & Fix Challenges:** Inject real failure modes (softmax collapse without `1 / sqrt(d_k)`, dropped B-tree median promotion, Raft double-vote split-brain) and verify the fix live against automated invariants.

---

## Interactive Labs

| # | Episode | Core Algorithm | Break & Fix Challenge |
| :- | :--- | :--- | :--- |
| `01` | **Transformer Self-Attention** | `Q·Kᵀ / √d_k`, causal mask, temperature softmax, weighted value sum | Unscaled dot-product softmax saturation (`mean_entropy` collapse) |
| `02` | **B-Tree & SQLite Disk Pages** | Order-M insertion, median page split, slotted page view, search trace | Dropped median promotion on split (broken child pointers & lost keys) |
| `03` | **Raft Distributed Consensus** | 5-node leader election, `RequestVote` / `AppendEntries`, log commits, crash recovery | Missing single-vote-per-term invariant (dual-leader split-brain) |

---

## Run Locally

```bash
git clone https://github.com/HemantGaikwad06/insideout.git
cd insideout
npm install
npm run dev
```

Run tests and production build:

```bash
npm test
npm run build
```

---

## Security & Privacy

100% static client-side execution inside your browser tab—no backend, no telemetry, and no network calls. See [SECURITY.md](SECURITY.md).

## Contributing

Want to contribute a new episode (e.g., *Git Internals*, *KV-Cache*, *WebRTC ICE*, *Mini Compiler*)? Follow the module standard in [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
