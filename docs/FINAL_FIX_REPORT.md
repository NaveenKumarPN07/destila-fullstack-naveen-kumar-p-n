# Destila — Final bug-fix and regression report
20 December 2026 | Original PERN stack and original CSV inputs preserved.

## Executive summary
The two reported blank-screen defects were reproduced by regression cases and corrected. All 127 automated tests pass with the supplied dataset (66 backend, 61 frontend); the production frontend build and Prisma schema validation pass. CSV API startup and built frontend HTTP response were checked. Docker/live PostgreSQL and the full browser walkthrough are not verified here (missing executables). This is not a certification of a live deployment.

## Root causes and changes
| Issue | Root cause | Correction / verification |
|---|---|---|
| What-if crash | An eager object literal evaluated unrelated `poLineIds.join()` for non-expedite scenarios. | Type-specific switch; all eight descriptions and manual scenarios tested, as well as replay of all five ranked types evaluated in December. |
| Inbox crash | The value of the customer hierarchy Map was itself a Map, not an array. | Recursively obtain the first record with safe empty handling; test individual/filtered expansion, all 518 rows, collapse, flat and empty states. Monetary totals remain deduplicated by their original grain. |
| Explorer inconsistent selections | Month changes left the old date/order/product/line active. | Context-keyed drill-down, valid-depth queries, parent breadcrumb navigation and supplier deep link; tested depth 1–4 and date context. |
| What-if stale results | Old state and late mutation responses could survive a context change/reset. | Key scenario session by planning context and replay location, abort stale work and only commit a valid response in its original context; reset clears draft, changes, result and replay banner. Repeatability and stale response tests pass. |
| Invalid scenario input | The form committed changes before validation / read missing data. | Type-specific local validation plus authoritative API validation; invalid/rejected or conflicting changes remain outside active changes. |
| Blank screens | No page-local error recovery. | React ErrorBoundary around route content, navigation outside it, retry and dashboard links, sanitized technical logging through browser console. Recovery tested. |
| Ambiguous presentation | Future absence of actuals, stale inbox interpretation, precision, unassigned owners and capped ranking were ambiguous. | Label static pages, future unreported quantities, capped ranking and assignment required; round chart tooltip quantities and keep existing shared INR formatter. Build/component suite pass; manual visual verification pending. |
| Missing CSV startup | Docker mounted a data folder without the required files. | Early preflight check with a clear path/error before migration; original data remains a separate required input. Docker runtime verification pending. |
| PO row discrepancy | CSV contained duplicate IDs with identical data. | Data-quality finding distinguishes 2,164 raw from 2,159 loaded; five exact duplicate rows, not five missing unique records. Unknown genuinely missing rows cannot be reconstructed. Synthetic DB import metadata and real CSV regression pass. |

The scoring engine, allocation algorithm, and simulation backend were deliberately not changed.

## 20 December follow-up: reference BOM for non-forecastable plan lines
The screenshot of PL-00461 exposed a blank table for a past-due build. The allocation engine correctly excludes past-due, completed and blocked lines from forecast allocation. The drill-down API now supplies a separate reference BOM if forecast materials are absent; the page explains missed, completed, unreported and blocked cases and never presents reference quantities as historical stock or shortages. PL-00461 retains 130 expected on-time units from 150 planned (86.67%) and shows the 12 exported BOM parts. The regression tests also confirmed that all 137 open December lines have material allocation data, and the 21 December line PL-00507 still renders its 12 forecast parts. Six additional automated cases passed. This follow-up modifies dashboard.service.js, ProductionExplorerPage.jsx and both existing regression suites; documentation is updated. The original CSV rows are untouched.

## Computed numerical verification
December 2026, as of 15 December 2026:

| Metric | Actual calculation |
|---|---:|
| Planned units | 25,250 |
| PRS | 23.8809360333% |
| Expected on-time units | 6,029.936348 |
| Units at risk | 19,220.063652 |
| Actual completed | 3,290 |
| Actual on-time | 2,660 |
| Actual late | 630 |
| Material readiness | 28.162376% |
| Adjusted readiness | 24.168082% |
| Execution yield | 75.711893% |
| Priced value at risk | ₹173,416,725.01 (₹17.34 crore) |
| Unpriced units (reported separately) | 800 |

Expedite PO-4827-3 to usable date 21 December 2026: PRS 26.4146607626%, improvement 2.533724729 percentage points, additional expected on-time units 639.765494, value unlocked ₹5,440,770.49 (₹54.41 lakh).

November historical back-test: prediction 38.49%, actual 34.45%, absolute error 4.04 pp, naive error 8.22 pp. Retrospective rather than independent model validation.

Unfiltered inbox: 518 open problems, 46 orders, ₹493,333,032 (₹49.33 crore) deduplicated order value, ₹347,967,769 (₹34.80 crore) deduplicated value at risk.

## Test execution and limitations
- Backend: 66/66, including 50 evaluated December action replays in existing backend test coverage, exact numerical checks and repeatability. The new baseline regression does not change production scores.
- Frontend: 61/61, including 29 integration tests and 26 scenario-helper tests. React integration uses jsdom and a mocked HTTP boundary backed by real CSV services; it is not a real-browser E2E run.
- Frontend production build: successful; nonfatal chunk-size warning. Prisma schema validation: successful.
- Prior revision fresh extraction: 65 backend and 56 frontend tests, build, and Prisma validation repeated successfully. Real CSV-backed API, built frontend index and JavaScript asset, preview proxy, dashboard baseline, 518 inbox rows and the expedite simulation all passed HTTP smoke checks.
- Docker + live PostgreSQL: not run. Browser launch attempted but the Chromium binary was absent. No claim of browser walkthrough, DB import or Docker startup success. Reused installed dependencies; fresh npm ci not tested in this final pass.
- Optional Monte Carlo not built; other modeling limitations remain in README and SCORING_ALGORITHM.md.
- User must add original dataset, fill genuine identity/hours and repository URL, and record real video/screenshots and provide actual AI conversation transcripts.

## Local final smoke checklist
1. Extract code ZIP and copy original data/ beside docker-compose.yml. Verify both CSV paths from README.
2. Run docker compose up --build; confirm database health, import, server health, client running; open localhost:3000. Use docker compose logs server if startup fails. Do not delete database volumes unless intentionally resetting them.
3. Select December 2026 and 15 Dec; compare dashboard to numerical results above.
4. In Chase List open a stock reallocation action in What-if; verify replay and Reset. Open an expedite action; create PO-4827-3 with usable date 21 Dec (not an arbitrary expedite), run and compare numbers. Add inventory, combine, remove, rerun. Invalid quantities/IDs must leave active changes unchanged. Change context and confirm old result/banner disappear.
5. Expand individual customer/order/product/material in Inbox, then Expand All, Collapse All, filter, flat mode and clear filter. Expected totals above.
6. Drill into Explorer, change month and confirm no old path; repeat at each depth and follow a supplier link. Confirm breadcrumbs and future-unreported labels.
7. Show November historical back-test and data-quality duplicate finding. Record the actual local demo and screenshots.
8. Verify the original company submission naming and all required candidate artifacts.

## Modified files

| File | Status |
|---|---|
| `README.md` | Modified |
| `client/src/components/common/PageErrorBoundary.jsx` | Added |
| `client/src/components/dashboard/BottleneckTable.jsx` | Modified |
| `client/src/components/dashboard/TopActions.jsx` | Modified |
| `client/src/hooks/useApi.js` | Modified |
| `client/src/layouts/AppLayout.jsx` | Modified |
| `client/src/pages/BacktestPage.jsx` | Modified |
| `client/src/pages/ChaseListPage.jsx` | Modified |
| `client/src/pages/DashboardPage.jsx` | Modified |
| `client/src/pages/DataQualityPage.jsx` | Modified |
| `client/src/pages/ProductionExplorerPage.jsx` | Modified |
| `client/src/pages/SuppliersPage.jsx` | Modified |
| `client/src/pages/ValueChainInboxPage.jsx` | Modified |
| `client/src/pages/WhatIfPage.jsx` | Modified |
| `client/src/services/api.js` | Modified |
| `client/src/utils/scenario.js` | Added |
| `client/tests/pages.integration.test.jsx` | Added |
| `client/tests/scenario.test.js` | Added |
| `docs/API_DOCUMENTATION.md` | Modified |
| `docs/DEMO_SCRIPT.md` | Modified |
| `docs/FINAL_FIX_REPORT.md` | Added |
| `docs/REQUIREMENTS_CHECKLIST.md` | Modified |
| `docs/TEST_REPORT.md` | Modified |
| `server/entrypoint.sh` | Modified |
| `server/src/ingestion/csv-reader.js` | Modified |
| `server/src/ingestion/quality-report.js` | Modified |
| `server/src/repositories/data.repository.js` | Modified |
| `server/src/services/dashboard.service.js` | Modified |
| `server/tests/integration/final-regression.test.js` | Added |
| `submission/02_DATA_NOTES.md` | Modified |
| `submission/04_AI_USAGE.md` | Modified |
