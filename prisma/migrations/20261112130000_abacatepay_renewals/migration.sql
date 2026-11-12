CREATE TABLE "abacatepay_renewals" (
  "id" UUID NOT NULL,
  "tenantId" INTEGER NOT NULL,
  "amountCents" INTEGER NOT NULL CHECK ("amountCents" >= 100),
  "providerCheckoutId" TEXT NOT NULL,
  "checkoutUrl" TEXT NOT NULL,
  "devMode" BOOLEAN NOT NULL,
  "paidAt" TIMESTAMP(3),
  "closedAt" TIMESTAMP(3),
  "periodEnd" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "abacatepay_renewals_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "abacatepay_renewals_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "abacatepay_renewals_providerCheckoutId_key" ON "abacatepay_renewals"("providerCheckoutId");
CREATE INDEX "abacatepay_renewals_tenantId_devMode_closedAt_idx" ON "abacatepay_renewals"("tenantId", "devMode", "closedAt");
