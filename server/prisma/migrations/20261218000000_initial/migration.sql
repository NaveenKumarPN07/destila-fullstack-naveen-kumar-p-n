-- CreateTable
CREATE TABLE "customers" (
    "customer_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "segment" TEXT NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("customer_id")
);

-- CreateTable
CREATE TABLE "vendors" (
    "vendor_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "lane" TEXT NOT NULL,

    CONSTRAINT "vendors_pkey" PRIMARY KEY ("vendor_id")
);

-- CreateTable
CREATE TABLE "people" (
    "person_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "role" TEXT NOT NULL,

    CONSTRAINT "people_pkey" PRIMARY KEY ("person_id")
);

-- CreateTable
CREATE TABLE "products" (
    "product_code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "uom" TEXT NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("product_code")
);

-- CreateTable
CREATE TABLE "sales_orders" (
    "so_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL,
    "due_date" DATE NOT NULL,
    "salesperson_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,

    CONSTRAINT "sales_orders_pkey" PRIMARY KEY ("so_id")
);

-- CreateTable
CREATE TABLE "sales_order_lines" (
    "so_line_id" TEXT NOT NULL,
    "so_id" TEXT NOT NULL,
    "fg_code" TEXT NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,
    "unit_price" DECIMAL(14,2),

    CONSTRAINT "sales_order_lines_pkey" PRIMARY KEY ("so_line_id")
);

-- CreateTable
CREATE TABLE "production_plan" (
    "plan_line_id" TEXT NOT NULL,
    "plan_version" TEXT NOT NULL,
    "plan_status" TEXT NOT NULL,
    "build_date" DATE NOT NULL,
    "so_id" TEXT NOT NULL,
    "fg_code" TEXT NOT NULL,
    "planned_qty" DECIMAL(14,3) NOT NULL,

    CONSTRAINT "production_plan_pkey" PRIMARY KEY ("plan_line_id")
);

-- CreateTable
CREATE TABLE "production_actuals" (
    "id" SERIAL NOT NULL,
    "source_row" INTEGER NOT NULL,
    "build_date" DATE NOT NULL,
    "so_id" TEXT NOT NULL,
    "fg_code" TEXT NOT NULL,
    "built_qty" DECIMAL(14,3) NOT NULL,

    CONSTRAINT "production_actuals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bom" (
    "id" SERIAL NOT NULL,
    "fg_code" TEXT NOT NULL,
    "rm_code" TEXT NOT NULL,
    "qty_per_fg" DECIMAL(14,4) NOT NULL,
    "bom_version" TEXT NOT NULL,
    "bom_status" TEXT NOT NULL,

    CONSTRAINT "bom_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "po_id" TEXT NOT NULL,
    "vendor_id" TEXT NOT NULL,
    "buyer_id" TEXT NOT NULL,
    "so_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL,
    "approved_at" TIMESTAMP(3),
    "currency" TEXT NOT NULL,
    "status" TEXT NOT NULL,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("po_id")
);

-- CreateTable
CREATE TABLE "purchase_order_lines" (
    "po_line_id" TEXT NOT NULL,
    "po_id" TEXT NOT NULL,
    "rm_code" TEXT NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,
    "unit_price" DECIMAL(14,2),
    "promised_date" DATE NOT NULL,
    "qty_received" DECIMAL(14,3) NOT NULL,

    CONSTRAINT "purchase_order_lines_pkey" PRIMARY KEY ("po_line_id")
);

-- CreateTable
CREATE TABLE "receipts" (
    "receipt_id" TEXT NOT NULL,
    "po_line_id" TEXT NOT NULL,
    "gate_date" DATE,
    "grn_date" DATE NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,

    CONSTRAINT "receipts_pkey" PRIMARY KEY ("receipt_id")
);

-- CreateTable
CREATE TABLE "quality_checks" (
    "id" SERIAL NOT NULL,
    "receipt_id" TEXT NOT NULL,
    "checked_at" TIMESTAMP(3) NOT NULL,
    "qty_passed" DECIMAL(14,3) NOT NULL,
    "qty_rejected" DECIMAL(14,3) NOT NULL,
    "checked_by" TEXT NOT NULL,

    CONSTRAINT "quality_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_snapshots" (
    "id" SERIAL NOT NULL,
    "snapshot_date" DATE NOT NULL,
    "rm_code" TEXT NOT NULL,
    "so_id" TEXT,
    "qty_usable" DECIMAL(14,3) NOT NULL,

    CONSTRAINT "inventory_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "value_chain_inbox" (
    "id" SERIAL NOT NULL,
    "source_row" INTEGER NOT NULL,
    "customer" TEXT NOT NULL,
    "so_id" TEXT NOT NULL,
    "so_due_date" DATE NOT NULL,
    "so_value" DECIMAL(16,2) NOT NULL,
    "fg_code" TEXT NOT NULL,
    "fg_name" TEXT NOT NULL,
    "build_date" DATE NOT NULL,
    "planned_qty" DECIMAL(14,3) NOT NULL,
    "value_at_risk" DECIMAL(16,2),
    "rm_code" TEXT NOT NULL,
    "rm_name" TEXT NOT NULL,
    "qty_needed" DECIMAL(14,3) NOT NULL,
    "qty_usable" DECIMAL(14,3) NOT NULL,
    "stage" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "days_in_stage" INTEGER NOT NULL,
    "root_cause" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "vendor" TEXT,
    "po_id" TEXT,

    CONSTRAINT "value_chain_inbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_runs" (
    "id" SERIAL NOT NULL,
    "checksum" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),
    "row_counts" JSONB,
    "report" JSONB,

    CONSTRAINT "import_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "data_quality_issues" (
    "id" SERIAL NOT NULL,
    "import_run_id" INTEGER NOT NULL,
    "check_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "severity" TEXT NOT NULL,
    "decision" TEXT NOT NULL,

    CONSTRAINT "data_quality_issues_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sales_order_lines_so_id_fg_code_idx" ON "sales_order_lines"("so_id", "fg_code");

-- CreateIndex
CREATE INDEX "production_plan_plan_version_build_date_idx" ON "production_plan"("plan_version", "build_date");

-- CreateIndex
CREATE INDEX "production_plan_so_id_fg_code_build_date_idx" ON "production_plan"("so_id", "fg_code", "build_date");

-- CreateIndex
CREATE INDEX "production_actuals_build_date_idx" ON "production_actuals"("build_date");

-- CreateIndex
CREATE INDEX "production_actuals_so_id_fg_code_build_date_idx" ON "production_actuals"("so_id", "fg_code", "build_date");

-- CreateIndex
CREATE INDEX "bom_fg_code_bom_version_idx" ON "bom"("fg_code", "bom_version");

-- CreateIndex
CREATE INDEX "purchase_orders_created_at_idx" ON "purchase_orders"("created_at");

-- CreateIndex
CREATE INDEX "purchase_order_lines_po_id_idx" ON "purchase_order_lines"("po_id");

-- CreateIndex
CREATE INDEX "purchase_order_lines_rm_code_promised_date_idx" ON "purchase_order_lines"("rm_code", "promised_date");

-- CreateIndex
CREATE INDEX "receipts_po_line_id_idx" ON "receipts"("po_line_id");

-- CreateIndex
CREATE INDEX "receipts_grn_date_idx" ON "receipts"("grn_date");

-- CreateIndex
CREATE INDEX "quality_checks_receipt_id_idx" ON "quality_checks"("receipt_id");

-- CreateIndex
CREATE INDEX "inventory_snapshots_snapshot_date_rm_code_so_id_idx" ON "inventory_snapshots"("snapshot_date", "rm_code", "so_id");

-- CreateIndex
CREATE INDEX "value_chain_inbox_stage_owner_idx" ON "value_chain_inbox"("stage", "owner");

-- AddForeignKey
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("customer_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_salesperson_id_fkey" FOREIGN KEY ("salesperson_id") REFERENCES "people"("person_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_order_lines" ADD CONSTRAINT "sales_order_lines_so_id_fkey" FOREIGN KEY ("so_id") REFERENCES "sales_orders"("so_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_order_lines" ADD CONSTRAINT "sales_order_lines_fg_code_fkey" FOREIGN KEY ("fg_code") REFERENCES "products"("product_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_plan" ADD CONSTRAINT "production_plan_so_id_fkey" FOREIGN KEY ("so_id") REFERENCES "sales_orders"("so_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_plan" ADD CONSTRAINT "production_plan_fg_code_fkey" FOREIGN KEY ("fg_code") REFERENCES "products"("product_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_actuals" ADD CONSTRAINT "production_actuals_so_id_fkey" FOREIGN KEY ("so_id") REFERENCES "sales_orders"("so_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_actuals" ADD CONSTRAINT "production_actuals_fg_code_fkey" FOREIGN KEY ("fg_code") REFERENCES "products"("product_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom" ADD CONSTRAINT "bom_fg_code_fkey" FOREIGN KEY ("fg_code") REFERENCES "products"("product_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom" ADD CONSTRAINT "bom_rm_code_fkey" FOREIGN KEY ("rm_code") REFERENCES "products"("product_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("vendor_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "people"("person_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_so_id_fkey" FOREIGN KEY ("so_id") REFERENCES "sales_orders"("so_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("po_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_rm_code_fkey" FOREIGN KEY ("rm_code") REFERENCES "products"("product_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_po_line_id_fkey" FOREIGN KEY ("po_line_id") REFERENCES "purchase_order_lines"("po_line_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quality_checks" ADD CONSTRAINT "quality_checks_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "receipts"("receipt_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quality_checks" ADD CONSTRAINT "quality_checks_checked_by_fkey" FOREIGN KEY ("checked_by") REFERENCES "people"("person_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_snapshots" ADD CONSTRAINT "inventory_snapshots_rm_code_fkey" FOREIGN KEY ("rm_code") REFERENCES "products"("product_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_snapshots" ADD CONSTRAINT "inventory_snapshots_so_id_fkey" FOREIGN KEY ("so_id") REFERENCES "sales_orders"("so_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_quality_issues" ADD CONSTRAINT "data_quality_issues_import_run_id_fkey" FOREIGN KEY ("import_run_id") REFERENCES "import_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

