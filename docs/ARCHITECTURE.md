# Architecture

```
CSV files ──► ingestion (csv-reader, quality-report, checksum) ──► PostgreSQL (Prisma)
                                                                       │ loaded once at start
                                                                       ▼
                              in-memory indexed dataset  (services/dataset.service.js)
                                                                       │
        ┌──────────────── engine (pure functions, no I/O) ─────────────┴───────────────┐
        │ historical-state → demand (plan + actual matching) → supplier / approval /    │
        │ quality models → incoming-stock sources → inventory roll-forward →            │
        │ allocation (shared stock) → readiness (PRS, value) → bottlenecks              │
        │ action-impact (counterfactuals) · scenario (what-if) · backtest · calibration │
        └───────────────────────────────────────────────────────────────────────────────┘
                                   │ cached contexts (cache.service.js)
                         Express routes (Zod-validated) ──► React SPA (nginx proxies /api)
```

**Why an in-memory engine?** The whole dataset is ~20k rows. Loading it once avoids N+1 queries, makes every number reproducible, lets the same code run in tests without a database, and lets a counterfactual re-run the full allocation in milliseconds (50 action scenarios ≈ 2 s, then cached).

**Same code path everywhere.** Actions, what-ifs and the back-test call the *same* `runReadiness()`; a scenario is an overlay (`mods`) on an immutable prepared context, never a mutation. Views (day/order/product) aggregate the same plan-line results and never re-allocate stock.

**CSV or PostgreSQL.** `data.repository.js` returns raw string rows from either source, so `buildDataset()` behaves identically (`DATA_SOURCE=db|csv`).

## Deviations from the brief (and why)
| Brief | Done | Reason |
|---|---|---|
| TypeScript | Plain JavaScript | Requested by the candidate |
| `csv-parse` | Small own RFC-4180 reader | Dependency-free so the tested engine runs anywhere; the files contain only simple quoting |
| Many small files per layer | Consolidated routes/controllers into `routes/index.js`; no `repositories/*` beyond one | "Consolidate closely related modules" |
| shadcn/ui | Hand-written Tailwind components | CLI needs network; unverifiable here |
| Prisma migrations | `prisma db push` fallback in `entrypoint.sh` | Migration SQL cannot be generated without the CLI. Run `npx prisma migrate dev --name init` once to create it; the entrypoint then uses `migrate deploy` |
| Monte Carlo | Not built | Optional; deterministic engine first |
| Lock files | Not generated | No registry access |
