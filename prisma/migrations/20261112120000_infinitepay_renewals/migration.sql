CREATE TABLE "infinitepay_renewals" (
    "id" UUID NOT NULL,
    "tenantId" INTEGER NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "checkoutUrl" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "transactionNsu" TEXT,
    "invoiceSlug" TEXT,
    "paidAt" TIMESTAMP(3),
    "periodEnd" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "infinitepay_renewals_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "infinitepay_renewals_amount_check" CHECK ("amountCents" >= 100)
);
CREATE UNIQUE INDEX "infinitepay_renewals_transactionNsu_key" ON "infinitepay_renewals"("transactionNsu");
CREATE INDEX "infinitepay_renewals_tenantId_expiresAt_idx" ON "infinitepay_renewals"("tenantId", "expiresAt");
ALTER TABLE "infinitepay_renewals" ADD CONSTRAINT "infinitepay_renewals_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
