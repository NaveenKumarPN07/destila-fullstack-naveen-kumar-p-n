# Final regression test report — 20 December 2026

The supplied CSV dataset was used unchanged. All numerical results are calculated by the original scoring engine, not hardcoded into application output.

| Check | Actual result |
|---|---|
| Backend `npm test` | 66 passed, 0 failed, 0 skipped |
| Frontend `npm test` | 61 passed, 0 failed, 0 skipped |
| React integration tests (included above) | 29 passed (jsdom, real-data fixtures and mocked HTTP boundary) |
| Scenario helper tests (included above) | 26 passed |
| Existing frontend tests (included above) | 6 passed |
| Backend historical, numerical and ingestion regressions | Passed, including all 50 evaluated December ranked-action replays |
| Production frontend build | Passed; Vite reports a chunk-size warning (about 744 kB) |
| Prisma schema validation | Passed |
| CSV-backed Express HTTP startup / health | Passed |
| Prior revision fresh extraction (original data + reused dependencies) | 65 backend / 56 frontend tests, production build and Prisma validation repeated successfully |
| Prior revision fresh extraction HTTP smoke | Passed: real CSV API health, built frontend index and JS asset, preview API proxy, December PRS, inbox count and expedite result |
| Real Chromium browser walkthrough | Attempted; blocked by missing browser executable before rendering |
| Docker Compose startup, live PostgreSQL migration/import | Not executed: Docker and PostgreSQL unavailable in this environment |
| Fresh dependency installation | Not repeated; previously installed lockfile dependencies reused |

## React coverage
All eight scenario descriptions and manual actions, all five action types actually available among the evaluated December rankings, successful and rejected scenario additions, multiple changes, removal, rerun, replay reset, stale requests across month/date changes, explorer month changes at each depth, correct parent breadcrumbs, supplier deep link, inbox individual expansion / all 518 records / filtered expansion / flat view / empty results, and page error recovery.

## 20 December follow-up
The exact past-due line PL-00461 (150 planned, 130 on time, 86.67% readiness) now shows an explanation and 12 static BOM reference parts instead of an empty forecast table. All 137 open December lines retain forecast material rows at the reference cutoff. The frontend tests also cover a completed line, unreported line, blocked line and future 21 Dec line. Six new automated cases passed, the production build and Prisma validation passed, and real CSV-backed HTTP checks passed for PL-00461, PL-00507 and the unchanged December PRS. No scoring or input data changed.

## Reproduce on your machine
Copy the original assignment's data folder beside docker-compose.yml before running.
- Server: `cd server; npm ci; npm test; npx prisma validate` (set DATABASE_URL to a valid PostgreSQL URL for schema validation).
- Client: `cd client; npm ci; npm test; npm run build`.
- Root: `docker compose up --build`.

Frontend integration and backend real-data regressions need the original data directory; when missing, dataset-dependent suites may skip or fail. Do not count a skipped test as passing. Check test totals. See FINAL_FIX_REPORT.md for the numerical results and limitations. The candidate must still perform the actual Docker and browser demo on Windows.
