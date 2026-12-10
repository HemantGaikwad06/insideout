# Contributing a New Episode to `InsideOut`

Every episode must include three synchronized parts under `src/labs/<episode>/`:

1. **`engine.ts`** — Pure, deterministic TypeScript implementation (zero external runtime dependencies) + an injectable bug flag for Break & Fix verification.
2. **`reference.ts`** — Clean, readable reference source (`<150` lines) with phase-to-line mappings.
3. **`<Episode>Lab.tsx`** — Interactive controls, live visualization, and `CodeSyncPane` wiring.

Before opening a pull request:

```bash
npm test
npm run build
```
