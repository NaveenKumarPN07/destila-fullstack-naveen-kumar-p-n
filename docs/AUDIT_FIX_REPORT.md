# Post-audit correction report — 18 December 2026

| Audit issue | Correction | Verification |
|---|---|---|
| Reallocation credited requested rather than available stock | Strict cumulative reserved-only transfer with immediate date and donor cap | Synthetic overdraft and conservation tests; real material balances |
| Ranked actions silently converted into extra inventory | Canonical changes, identical simulator and rank engine | All 50 evaluated actions replay exactly; API checks |
| Historical common materials looked at future data | Cutoff-specific free/reserved/PO classification, known QC history | Synthetic future-invariance tests and real Nov deletion test |
| End-of-day forecasted elapsed date | Separate before/opening/end-of-day; explicit reporting coverage and forecast start | Boundary regressions |
| Current cancellations changed plan denominator | Original plan headline, separately adjusted plan | 25,250 original, 24,950 adjusted |
| Roll-forward used netting across events | Chronological usable receipts and consumption; unmet movements flagged | Synthetic chronology, conservation |
| BOM anomalies and booking | Aggregate repeated component needs, invalid BOM blocks, known accepted quantity immutable | Regression tests |
| Calibration mismatch | Comparable future plan lines at eligible historical origins | Real November/December back-test |
| Missing price and ownership | Unknown at-risk quantity preserved; inferred/unassigned owner labelled | Existing valuation and new API tests |
| Deploy reproducibility | Both lockfiles, initial migration, CSV-only API fallback | Prisma schema validation/client generation; frontend production build |

## Corrected business results
Opening 15 Dec 2026: 25,250 planned; 3,290 credited completed (2,660 on time, 630 late); material-feasible on-time 7,111 (28.1624%); additional expected on-time 3,369.9363; expected on-time 6,029.9363 (23.880936%); at risk 19,220.0637; priced value at risk INR 173,416,725.01; 800 unpriced at-risk units. Yield 75.7119%. Adjusted current cancellation plan: 24,950 planned, 24.168082% PRS, priced risk INR 171,595,224.01. 208 generated unique candidates, 50 evaluated. First: expedite PO-4827-3, hypothetical usable 21 Dec, +639.7655 expected on-time units, +2.533725 points, INR 5,440,770.49 estimated value unlocked. No supplier commitment. Actions are not additive.

November 1 back-test: 38.49% improved vs 34.45% actual, +4.04 points; naive 42.67%, +8.22 points. Predicted material-only 47.74%. Raw actual 14,670; credited plan completion 11,520; on-time 7,510. See submission/03_BACKTEST.md and script.

## Deliberately unchanged
React/JavaScript/PERN/Prisma/Docker stack; deterministic model; all original screens and endpoints. No LLM required to score. Original CSVs excluded from package. No fabricated screenshots, videos, repositories or transcripts.
## Remaining
Live database import and Docker start, real browser workflow, recording and personal submission details must be verified by candidate. Static master-data history unavailable; common replenishment is a sensitivity assumption; retrospective calibration not independent validation; no labour/machine constraints; deterministic expectation is approximate.
