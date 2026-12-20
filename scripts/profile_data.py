"""Reproducible data profile for the Destila pack. Usage: python3 scripts/profile_data.py <data_dir>
Read-only; recalculates every anomaly count quoted in docs/DATA_PROFILE.md."""
import sys, glob, os, pandas as pd
root = sys.argv[1] if len(sys.argv) > 1 else "data"
R = {os.path.basename(f)[:-4]: pd.read_csv(f, dtype=str, keep_default_na=False)
     for f in glob.glob(f"{root}/tables/*.csv") + glob.glob(f"{root}/bonus/*.csv")}
n = lambda s: int(s.sum())
pol, rc, qc, po, pp, pa, inv = (R[k] for k in ["purchase_order_lines","receipts","quality_checks","purchase_orders","production_plan","production_actuals","inventory_snapshots"])
pp["q"] = pp.planned_qty.astype(float)
print("row counts:", {k: len(v) for k, v in sorted(R.items())})
print("plan by version:\n", pp.groupby(["plan_version","plan_status"]).q.agg(["count","sum"]))
print("duplicate PO-line ids:", n(pol.po_line_id.duplicated()), "| identical production_actuals rows:", n(pa.duplicated()))
print("receipts missing gate_date:", n(rc.gate_date == ""), "| receipts without QC:", n(~rc.receipt_id.isin(qc.receipt_id)))
print("POs without approved_at:", n(po.approved_at == ""), "| inventory rows with empty so_id (free stock):", n(inv.so_id == ""))
bom_rm = set(R["bom"].rm_code); print("BOM raw materials absent from every snapshot:", sorted(bom_rm - set(inv.rm_code)))
