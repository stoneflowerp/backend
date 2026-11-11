-- CreateEnum
CREATE TYPE "QuoteStatus" AS ENUM ('RASCUNHO', 'ENVIADO', 'APROVADO', 'REPROVADO', 'EXPIRADO', 'CANCELADO', 'CONVERTIDO_EM_OS', 'SUBSTITUIDO');

-- CreateEnum
CREATE TYPE "QuoteItemType" AS ENUM ('PART', 'SERVICE');

-- CreateTable
CREATE TABLE "quotes" (
    "id" SERIAL NOT NULL,
    "tenantId" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "status" "QuoteStatus" NOT NULL DEFAULT 'RASCUNHO',
    "clientId" INTEGER NOT NULL,
    "equipmentId" INTEGER NOT NULL,
    "technicianId" INTEGER,
    "customerSnapshot" JSONB,
    "orderId" INTEGER,
    "appliedToOrder" BOOLEAN NOT NULL DEFAULT false,
    "reportedIssue" TEXT NOT NULL,
    "diagnosis" TEXT NOT NULL,
    "accessories" TEXT,
    "condition" TEXT,
    "serial" TEXT,
    "internalNotes" TEXT,
    "customerNotes" TEXT,
    "terms" TEXT,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validUntil" TIMESTAMP(3) NOT NULL,
    "executionDays" INTEGER NOT NULL,
    "warrantyDays" INTEGER NOT NULL,
    "discountCents" INTEGER NOT NULL DEFAULT 0,
    "surchargeCents" INTEGER NOT NULL DEFAULT 0,
    "diagnosticCents" INTEGER NOT NULL DEFAULT 0,
    "subtotalCents" INTEGER NOT NULL,
    "totalCents" INTEGER NOT NULL,
    "approvedCents" INTEGER,
    "approvedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_items" (
    "id" SERIAL NOT NULL,
    "quoteId" INTEGER NOT NULL,
    "type" "QuoteItemType" NOT NULL,
    "partId" INTEGER,
    "serviceId" INTEGER,
    "description" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitCents" INTEGER NOT NULL,
    "costCents" INTEGER,
    "discountCents" INTEGER NOT NULL,
    "totalCents" INTEGER NOT NULL,
    "optional" BOOLEAN NOT NULL DEFAULT false,
    "accepted" BOOLEAN,

    CONSTRAINT "quote_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_events" (
    "id" SERIAL NOT NULL,
    "quoteId" INTEGER NOT NULL,
    "actorId" INTEGER,
    "action" TEXT NOT NULL,
    "previous" JSONB,
    "next" JSONB,
    "reason" TEXT,
    "channel" TEXT,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quote_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_links" (
    "id" SERIAL NOT NULL,
    "quoteId" INTEGER NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quote_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_forecasts" (
    "id" SERIAL NOT NULL,
    "quoteId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "installment" INTEGER NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "method" TEXT,
    "invoiceId" INTEGER,

    CONSTRAINT "quote_forecasts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "quotes_tenantId_status_issuedAt_id_idx" ON "quotes"("tenantId", "status", "issuedAt", "id");

-- CreateIndex
CREATE INDEX "quotes_status_validUntil_idx" ON "quotes"("status", "validUntil");

-- CreateIndex
CREATE INDEX "quotes_tenantId_orderId_idx" ON "quotes"("tenantId", "orderId");

-- CreateIndex
CREATE UNIQUE INDEX "quotes_tenantId_number_revision_key" ON "quotes"("tenantId", "number", "revision");

-- CreateIndex
CREATE INDEX "quote_items_quoteId_idx" ON "quote_items"("quoteId");

-- CreateIndex
CREATE INDEX "quote_events_quoteId_id_idx" ON "quote_events"("quoteId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "quote_links_tokenHash_key" ON "quote_links"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "quote_forecasts_quoteId_kind_installment_key" ON "quote_forecasts"("quoteId", "kind", "installment");

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "order_services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_items" ADD CONSTRAINT "quote_items_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_events" ADD CONSTRAINT "quote_events_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_links" ADD CONSTRAINT "quote_links_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_forecasts" ADD CONSTRAINT "quote_forecasts_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "quotes_one_applied_order" ON "quotes" ("orderId") WHERE "appliedToOrder" AND "orderId" IS NOT NULL;
