# API
Base `/api`. Interactive docs at `/api/docs` (Swagger UI). All query/body input is Zod-validated; errors are `{ "error": { "message", "details?" } }` with no stack traces. Defaults: `month=2026-12`, `asOfDate=2026-12-15`, `cutoffMode=opening` (the back-test uses `before`).

| Method | Path | Purpose |
|---|---|---|
| GET | /health | liveness + dataset loaded |
| GET | /dashboard | `{month, asOfDate, planVersion, summary{plannedQty, actualCompletedQty, actualOnTimeQty, expectedOnTimeQty, quantityAtRisk, readinessScore, valueAtRisk, unpricedQuantity,…}, dailyReadiness[], topBottlenecks[], topActions[], dataWarnings[]}` |
| GET | /readiness/monthly | month summary + grouped results |
| GET | /readiness/daily · /orders · /products | grouped rows; optional filters `date`, `soId`, `fgCode` (re-aggregate the same plan lines) |
| GET | /readiness/plan-lines/:id | full explanation: materials, shortages, PO sources with expected usable quantity; separate reference BOM for lines without forecast allocation |
| GET | /orders/:id · /materials/:id · /purchase-orders/:id | drill-down details |
| GET | /suppliers · /suppliers/:id | delivery, quality, pending/overdue POs, affected units |
| GET | /chase-list | ranked actions; filters `owner`, `supplier`, `actionType`, `urgentWithinDays` |
| POST | /scenarios/simulate | `{month?, asOfDate?, changes[]}` (ADD_INVENTORY, MOVE_PO_DATE, APPROVE_PO, CLEAR_QUALITY, APPROVE_BOM, EXPEDITE_PO, REALLOCATE_STOCK, RAISE_PO; max 20) |
| GET | /backtest | `month`, `asOfDate`, `evalThrough` (default 2026-11 / 2026-11-01) |
| GET | /inbox | bonus inbox; filters `q, customer, vendor, severity, owner, stage, sort=daysInStage, sortDir` |
| GET | /data-quality | recalculated quality report |

`ChaseAction` fields: `priority, actionId, actionType, title, rootCause, materialCode, purchaseOrderId?, supplierName?, ownerName?, ownerBasis, affectedOrderIds, affectedBuildDates, baselinePrs, scenarioPrs, impactPercentagePoints, additionalBuildableUnits, estimatedValueUnlocked|null, daysToFirstAffectedBuild, assumptions[], scenarioChanges[], note?`.

## Canonical scenarios
All actions replay using their exact `scenarioChanges` array and the same baseline context. Types and fields:
- ADD_INVENTORY: rmCode, quantity, availableDate, optional soId.
- EXPEDITE_PO: poLineIds[], expectedUsableDate (approved outstanding PO lines only).
- REALLOCATE_STOCK: fromSoId, toSoId, rmCode, quantity, transferDate (forecast start only; reserved stock only).
- RAISE_PO: rmCode, quantity, expectedUsableDate, optional soId.
- MOVE_PO_DATE: poLineId, newPromisedDate (approved outstanding PO).
- APPROVE_PO: poId, approvalDate.
- CLEAR_QUALITY: receiptId, passedQuantity, usableDate (known accepted quantity cannot change).
- APPROVE_BOM: fgCode, bomVersion (valid pending BOM).
Dates are real ISO calendar dates and cannot precede forecast start. Pass month, asOfDate, cutoffMode and optional planVersion consistently. Negative impacts remain visible. Dashboard exposes originalPlan, adjustedPlan, excludedCancelledQty, materialReadinessScore, unpricedAtRiskQty, productionReportedThrough, forecastStart, common-material policy, candidate/evaluation counts. Back-test includes raw actuals, credited completion, sensitivity and retrospective label.

### Reference BOM when allocation is unavailable
The plan-line endpoint keeps `materials` empty if there is no forecast allocation. `referenceBom` is null or contains the selected exported BOM version, approval/validity flags and static part requirements (`qtyPerFg`, `plannedRequirement`, `uom`, `status`). Planned requirement = per-unit quantity × original planned quantity. This is not historical BOM validation, inventory or consumption.
