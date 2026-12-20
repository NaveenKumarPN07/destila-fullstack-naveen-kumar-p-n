# Database schema (Prisma → PostgreSQL)
Defined in `server/prisma/schema.prisma`. 17 models: the 15 source tables plus `ImportRun` and `DataQualityIssue`.

| Model (table) | Key | Notes |
|---|---|---|
| Customer, Vendor, Person, Product | source id | Product `type` FG/RM |
| SalesOrder | `so_id` | FK customer, salesperson (Person); `due_date` is `@db.Date` |
| SalesOrderLine | `so_line_id` | FK order, product (FG); qty/unit_price Decimal, price nullable |
| ProductionPlan | `plan_line_id` | index `(plan_version, build_date)`, `(so_id, fg_code, build_date)` |
| ProductionActual | internal autoincrement `id` + `source_row` | no source id exists; **no uniqueness** (44 identical rows are kept) |
| Bom | internal `id` | index `(fg_code, bom_version)`; no uniqueness; two FKs to Product |
| PurchaseOrder | `po_id` | FK vendor, buyer (Person), sales order; `approved_at` nullable |
| PurchaseOrderLine | `po_line_id` | 5 exact duplicates dropped at import (recorded) |
| Receipt | `receipt_id` | `gate_date` nullable (346 missing) |
| QualityCheck | internal `id` | one per receipt in the data but no unique constraint is imposed |
| InventorySnapshot | internal `id` | `so_id` null = free stock; index `(snapshot_date, rm_code, so_id)` |
| ValueChainInbox | internal `id` + `source_row` | bonus export; `vendor`, `po_id`, `value_at_risk` nullable |
| ImportRun | `id` | checksum, status, row counts, full quality report (JSON) |
| DataQualityIssue | `id` | FK ImportRun; one row per check |

Conventions: calendar dates are IST dates in `DATE` columns; source timestamps are stored as instants with +05:30 applied at import and read back as IST dates. Quantities and money are `Decimal`. Unknown values are `NULL`, never zero. All `unit_price` values are rupees before tax regardless of the `currency` column.
