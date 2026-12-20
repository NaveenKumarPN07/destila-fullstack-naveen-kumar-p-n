# Scoring algorithm

**PRS = Σ ExpectedOnTimeQty ÷ Σ PlannedQty × 100**, always summed over plan lines (never an average of percentages). Month, day, order and product views are sums of the *same* plan-line results.

## Pipeline for a request `(month, asOfDate, cutoffMode)`
1. **Cutoff** (`historical-state`): `before` → event date < asOf (mandatory back-test); `opening` → same-day opening snapshot known; events strictly before asOf (default dashboard); `endOfDay` → events ≤ asOf, forecast begins next day.
2. **Plan** (`demand`): one plan version per build month (final preferred; versions never combined). Universe = target month + earlier months (their open lines compete for stock). Original plan includes all lines; optional adjusted plan excludes current cancelled orders, explicitly labelled because cancellation dates are unavailable.
3. **Actuals matching**: `production_actuals` has no plan id. Batches are processed chronologically; each fills the earliest unfulfilled plan line of the same order+product, capped at plan demand. Credit before/at the line's build date is *on time*, after it *late*. Surplus is reported, never credited. Identical rows stay separate batches.
4. **Stock** (`inventory`): latest snapshot known at the cutoff (never summed), which is the state at the *start* of its date. Rolled forward over `[snapshot, cutoff)`: + passed quantity of receipts that became usable (`max(GRN, QC date)`), − BOM × builds (own reservation first, then free). Parts never present in any snapshot are rebuilt from the whole ledger (lower confidence). Common parts (free stock only, no known POs) are classified independently at each cutoff; the replenished policy assumes external replenishment, not verified stock. Snapshot sensitivity constrains them.
5. **Incoming supply** (`incoming-stock`, `supplier`, `approval`, `quality`). For each open PO line, `Outstanding = max(0, ordered − Σ receipts known at cutoff)` (the cumulative `qty_received` column is never used). Expected cumulative usable quantity by date R:
   `cum(R) = Outstanding × P(usable by R) × QualityPassRate`
   * *Approved PO:* `P = Σ_lag p(lag) · P(delay ≤ R − promised − lag | still not arrived)`. Delay distribution = quantity-weighted Kaplan-Meier of historical deliveries **plus right-censored overdue open lines**, smoothed per supplier: `(n·p + k·fallback)/(n+k)`, k=5, fallback = lane if ≥5 observations else global. If no history remains after conditioning, a documented fallback probability (0.10) applies.
   * *Unapproved PO:* modelled end-to-end — remaining approval wait (KM conditioned on age, other unapproved POs censored) + post-approval lead + inspection lag. Promised date is ignored, and approval risk is **not** multiplied in again.
   * *Arrived but uninspected:* `qty × passRate × P(lag ≤ elapsed + x | lag ≥ elapsed)`.
   * *Pass rate:* supplier+material → supplier → material → global (≥5 checks each); never 100% by default.
   * Timing is a convolution (delay + lag), so it is joint rather than a product of marginals.
6. **Allocation** (`allocation`): lines sorted by build date, SO due date, plan_line_id. Per line: add *incremental* supply since the last date; `buildable = max(0, min(remaining, ⌊available ÷ qtyPerFG⌋ over every BOM part))`; consume own reservation then free stock; carry forward. Pending/missing BOM → **blocked** (0 expected, reason stated).
7. **Line result**: `Expected = min(planned, ActualOnTime + buildable × executionYield)`; missed build dates get no forecast; `AtRisk = max(0, planned − expected)`; `ValueAtRisk = AtRisk × quantity-weighted unit price` (null when unpriced, never zero).
8. **Execution yield** (`calibration`): of the material-feasible on-time output predicted for each *completed* month (as of that month's start), the share that was actually built on time. Current dashboard: 75.71% = (6,050 + 7,510)/(7,503 + 10,407). October calibration uses the 5 Oct opening snapshot; November starts strictly before 1 Nov. Only comparable additional on-time production and additional material-feasible forecasts count; completed months only, clipped to [0,1]. Captures labour/machine/scheduling delay the material model cannot see.

## Bottlenecks and actions
Per line: capacity per part = ⌊available ÷ qtyPerFG⌋; primary = lowest capacity below remaining; others below remaining are secondary; shortage = max(0, need − available). Month ranking attributes each line's units at risk to its primary part.
**Actions** are generated from real bottlenecks (expedite an open PO, approve an unapproved PO, clear a pending inspection, raise a PO where none exists, approve a pending BOM, move leftover reserved stock between orders), each applied as an overlay and re-scored by the same engine. Ranked by additional on-time units, value unlocked, earliest affected date, id. Impacts are one-at-a-time and **not additive**. Expedites assume shipment in 3 days (optimistic, labelled); new POs use the material's median historical lead time. Owners come only from real links (PO buyer, inspector on the check, inbox owner for BOMs); otherwise "Unassigned" with the basis stated.

## What-if
Validated changes become overlays on the cached context; the dataset is never mutated (tested). The original plan stays the denominator. An expedite replaces the outstanding PO schedule, not its quantity. Reallocation subtracts from donor reserved stock and adds exactly that quantity to recipient reservation, never touching free stock; transfers are only immediate and limited by opening balance. Known inspection pass quantity is immutable when only booking is pending. Duplicate/conflicting PO changes and retroactive dates are rejected. Material readiness is reported before yield. Past unreported dates are uncertain, not forecast or treated as confirmed misses.

## Known limitations
* No inventory ledger: roll-forward is reconstructed (it matches ~90% of snapshot keys).
* No history of plan versions, BOM approval or promised-date changes: the back-test uses the final plan, today's BOM status and latest promised dates.
* Min of expected quantities ≠ expected minimum (optimistic for many-part products); a Monte Carlo would address it — not built.
* Execution yield is a calibration, not a causal model; with two months of history it is crude.
* Backlog from missed earlier lines is not forecast as consuming stock.
* Reallocation actions move stock between customers' orders — a commercial decision the data cannot judge.
