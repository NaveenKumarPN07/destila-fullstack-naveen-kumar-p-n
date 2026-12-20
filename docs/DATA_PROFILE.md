# Data profile (Phase 1) — recalculated from the supplied CSVs
Reproduce with `python3 scripts/profile_data.py <data_dir>`. Reference date: 15 Dec 2026. Original CSVs are untouched.

## Row counts (actual vs. requirements HTML)
All 15 files match the HTML except: receipts 2,196 (HTML 2,205, -9) and quality_checks 2,172 (HTML 2,181, -9). Cause unknown; recorded as an unresolved discrepancy, not patched.

## Plan (computed, not hardcoded)
| Version | Status | Lines | Units |
|---|---|---:|---:|
| 2026-10 | final | 154 | 17,050 |
| 2026-11 | final | 208 | 21,800 |
| 2026-12 | final | 238 | 25,250 |
| 2027-01 | draft | 225 | 23,400 |

One version per build month, so no cross-version combining is needed.

## Findings and proposed handling
| # | Finding | Evidence | Proposed handling |
|---|---|---|---|
| 1 | 5 duplicate PO lines | identical rows for PO-4184-1, 4206-1, 4250-1, 4258-1, 4266-1 | Exact duplicates of the same line: keep one, log the rest. Receipts reference the id once. |
| 2 | 44 identical production_actuals rows (103 rows share a date/SO/FG key) | e.g. SO-101 CH-60-BB 2026-10-15 has 150 x3, 50 x2 | Keep all as separate batches (no id to prove otherwise); flag as ambiguous; test sensitivity of the score to de-duplicating. |
| 3 | 65 POs with no approved_at | all have status=draft; 88 lines | Treat as not approved. 7 draft POs nevertheless have receipts: flag as contradiction. |
| 4 | 346 receipts missing gate_date | mostly Aug/Sep | Use grn_date as lower-confidence proxy (median GRN is 2 days after gate). |
| 5 | GRN before gate on 6 receipts; 1 QC before gate | | Flag; keep. |
| 6 | 104 receipts booked before PO approval | | Flag as process anomaly; approval timestamps are not a hard gate for physical arrival. |
| 7 | 24 receipts without a QC row (all Dec GRNs) | | Pending inspection, not 100% pass. |
| 8 | Receipts exceed PO line qty by 1 unit on 7 lines | e.g. PO-4421-1 255 vs 256 | Outstanding = MAX(0, ordered - received); flag. |
| 9 | qty_received equals receipt sum on all 2,159 lines | | It is the latest cumulative figure, so never used for history; rebuild from receipts by cutoff. |
| 10 | QC passed + rejected equals receipt qty for every check; one check per receipt | | Uniqueness of receipt_id in QC is safe. Global pass rate 98.5%. |
| 11 | 5 BOM raw materials in no snapshot: RM-BKP-60, RM-BUR-BR, RM-GLS-90CV, RM-ICH-0001, RM-MTB-75 | all 12 snapshots hold 68 distinct RMs | **Decision changed after testing:** NOT zero. These parts have POs, receipts and builds, and their ledger (passed receipts − BOM consumption) never goes negative, so they are tracked but missing from the export. Stock is rebuilt from the ledger and flagged lower-confidence. Treating them as zero made the 1 Nov back-test 26 points too low. |
| 11b | 10 "common parts" (screws, labels, manuals…) appear only as free stock, have **no purchase orders**, and weekly consumption often exceeds opening stock (e.g. 42,420 screws used vs 28,166 on hand) | RM-SCR-0408 etc.; 0 of 518 inbox rows mention them | Assumed replenished outside the PO system; cutoff-specific classification uses only eligible rows. Treated as non-constraining (`commonPartsPolicy`, configurable; sensitivity in 03_BACKTEST). |
| 11c | Snapshot semantics | passed+booked receipts − BOM consumption reproduces snapshot deltas when events in `[D0, D1)` are used | A snapshot dated D is the state at the **start** of D. Used to roll the latest snapshot forward to the cutoff. |
| 12 | Snapshot keys appear and vanish between dates; only 10 free-stock rows per date | | Use latest eligible snapshot only; never sum. Reserved stock is per (rm, SO). |
| 13 | 2 FGs have only pending BOMs: CH-90-BC, HB-4B-BR (32 pending lines); all BOMs are version 1 | | Blocked/uncertain with explanation, not 100%. No BOM approval dates exist, so history cannot be reconstructed. |
| 14 | 3 Dec plan lines (300 units) belong to cancelled SOs; 4 Dec lines (SO-128 CH-60-BB, 800 units) have no sales-order line (so no price) | | Cancelled: retained in original plan; explicit current-status adjustment excludes 300 units. Unpriced: reported as unpriced quantity, never zero price. |
| 15 | 350 of 825 plan lines are built after the SO due date | | Informational; sort order uses build_date first. |
| 16 | Actuals do not line up with plan dates: 56 (SO, FG, date) keys have no plan line that day (10,850 units), 12 keys exceed that day's plan | | Matching strategy: FIFO against earliest unfulfilled plan line of the same SO+FG; credit capped at plan; late vs. on-time tracked. |
| 17 | 77% of gated receipts arrive after the promised date (median +7 days, p75 +20, max +111) | | Promised dates are weak; supplier delay model is central. |
| 18 | 434 PO lines still open; 392 are past promise (oldest July) | | Overdue conditioning and survivorship bias are real concerns, as the spec anticipated. |
| 19 | Approval delay: median 0.46 days, p75 2.7, max 75.5 (1,493 approved POs) | | Feeds the approval model. |
| 20 | Inbox: 518 rows, 46 SOs. Summing so_value across rows gives 6.27bn vs 0.49bn deduped by SO; value_at_risk raw sum 1.80bn vs 0.35bn deduped by SO+FG+build date; 12 rows have empty value_at_risk (all "PO not raised") | | Dedupe at SO / finished-product grain; show empty VaR as unknown. |

No orphaned foreign keys were found in any file, no non-ISO dates, and no qty <= 0.

## Early signal for the back-test (not a model result)
Credited November production, capped at plan per (SO, FG), is about 11,770 of 21,800 units (54%); raw November builds total 14,670, of which 2,480 were for SO/product pairs not planned in November. The real back-test must define "credited" carefully; this figure is only a sanity range.
