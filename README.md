# Destila — Plan Readiness and Decision Intelligence

Answers two questions for the factory, from the supplied data only:

1. **How much of the production plan can realistically be built on time?** → the *Plan Readiness Score* (PRS).
2. **What single corrective action should management do first?** → the *Chase list*, ranked by measured impact.

Plain JavaScript (no TypeScript) end to end: React + Vite + Tailwind + Recharts + TanStack Query/Table + React Router on the front; Node + Express + Prisma + PostgreSQL + Zod + Pino + Helmet + Swagger on the back.

## Status — final regression revision (20 December 2026)
| Part | State |
|---|---|
| Scoring, historical reconstruction, allocator, counterfactuals, real-data back-test | Implemented and tested with supplied CSVs (66 backend tests passed) |
| HTTP API | Tested in CSV mode with Supertest |
| React UI | Production build and 61 frontend tests passed, including 29 integration tests; manual browser walkthrough still needed |
| Prisma | Client generated; schema validated; initial SQL migration generated |
| PostgreSQL importer, Docker Compose | Implemented, not executed against a live PostgreSQL instance or Docker daemon in this environment |
| Package locks | Included for server and client |
| Monte Carlo simulation | Optional; not implemented |
See `docs/TEST_REPORT.md`, `docs/FINAL_FIX_REPORT.md` and the earlier `docs/AUDIT_FIX_REPORT.md`.

## Run it
```bash
# 1. put the original supplied data directory beside this README (data/tables/*.csv, data/bonus/value_chain_inbox.csv); not included in code ZIP
docker compose up --build
# frontend http://localhost:3000   API http://localhost:8000/api   Swagger http://localhost:8000/api/docs
```
Startup: PostgreSQL healthy → schema applied → CSVs imported (skipped if the checksum is unchanged) → API → nginx frontend.

```bash
docker compose down            # stop
docker compose down -v         # stop and wipe the database volume (reset)
cd server && npm ci && npm test      # real-data tests require supplied data
cd server && DATA_SOURCE=csv DATA_DIR=../data npm start   # API without PostgreSQL
cd server && node scripts/run-backtest.js ../data         # back-test + sensitivity as JSON
```

### Windows PowerShell — verify the dataset first

Extract this code ZIP, then copy the **original assignment data folder** into the extracted root (not into server/). From that root:

```powershell
Test-Path .\data\tables\customers.csv
Test-Path .\data\bonus\value_chain_inbox.csv
docker compose up --build
```

Both paths must be True. Do not create empty replacement CSVs. If startup reports missing files, stop and correct the folder layout. The importer deduplicates five identical PO-line rows; no CSV edits are needed. Docker runtime and PostgreSQL integration must be verified locally. Run frontend tests separately with `cd client; npm ci; npm test` and run the backend tests from server/. The frontend suite includes real-data-backed React integration tests, not a full browser end-to-end test.

## Headline results (computed, not hardcoded)
* **December, as of 15 Dec 2026:** PRS **23.88%** — 6,029.94 of 25,250 original planned units expected on time; ≈₹17.34 Cr priced order value at risk (800 units of SO-128 have no price and are reported separately).
* **Back-test, 1 Nov → November:** predicted **38.49%** on-time vs actual **34.45%** (+4.04 points); the naive baseline was +8.22. See `submission/03_BACKTEST.md` for the honest history (the first version was off by 26 points).

Optional current-cancellation adjusted plan: 24,950 units, 24.17% PRS. Material-only readiness: 28.16%; historical execution yield: 75.71%. The back-test is retrospective, not independent validation.

## How the score works (short)
`PRS = Σ expected on-time units ÷ Σ planned units`, built bottom-up from every plan line. For each line, in build-date order, the allocator gives it stock (its order's reserved stock first, then free stock) plus the *incremental* expected usable incoming material, and builds `min(remaining, floor(available ÷ qty-per-unit) for every BOM part)`. Incoming supply is probabilistic: delivery-delay history (conditioned on "still not arrived", with censored overdue POs), approval wait, inspection lag and quality pass rate. Full detail and every assumption: `docs/SCORING_ALGORITHM.md`.

## Known limitations
No inventory ledger, no plan/BOM/promise-date history, no approver or inspector assignment for pending items, no labour/machine data. Deterministic expectation ≠ expected minimum. Execution yield is a calibration, not a causal model. Details in the docs.

## Confidentiality
`data/` is git-ignored; nothing is sent to external services. Delete the data per the assignment's instructions after the process.

Docs: `docs/ARCHITECTURE.md` · `DATABASE_SCHEMA.md` · `SCORING_ALGORITHM.md` · `API_DOCUMENTATION.md` · `TEST_REPORT.md` · `DATA_PROFILE.md` · `REQUIREMENTS_CHECKLIST.md` · `DEMO_SCRIPT.md`
