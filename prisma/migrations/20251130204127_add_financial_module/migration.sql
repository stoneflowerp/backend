/*
  Warnings:

  - You are about to drop the `Address` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `ChecklistItem` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `Contact` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `Equipment` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `EquipmentOnOrder` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `Evidence` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `Expense` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `FinancialConfig` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `Invoice` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `ItemEstoque` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `Lead` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `Localizacao` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `MovimentacaoEstoque` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `Note` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `OrderInvoice` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `OrderPart` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `OrderPayment` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `OrderServiceItem` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `OrderType` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `ReservaEstoque` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `Service` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `StatusHistory` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `SystemSetting` table. If the table is not empty, all the data it contains will be lost.
  - Added the required column `updatedAt` to the `payments` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('rascunho', 'emitida', 'paga', 'pago_parcial', 'vencida', 'cancelada');

-- DropForeignKey
ALTER TABLE "Address" DROP CONSTRAINT "Address_clientId_fkey";

-- DropForeignKey
ALTER TABLE "ChecklistItem" DROP CONSTRAINT "ChecklistItem_orderTypeId_fkey";

-- DropForeignKey
ALTER TABLE "CommissionPayment" DROP CONSTRAINT "CommissionPayment_technicianId_fkey";

-- DropForeignKey
ALTER TABLE "Contact" DROP CONSTRAINT "Contact_clientId_fkey";

-- DropForeignKey
ALTER TABLE "Equipment" DROP CONSTRAINT "Equipment_clientId_fkey";

-- DropForeignKey
ALTER TABLE "EquipmentOnOrder" DROP CONSTRAINT "EquipmentOnOrder_equipmentId_fkey";

-- DropForeignKey
ALTER TABLE "EquipmentOnOrder" DROP CONSTRAINT "EquipmentOnOrder_orderServiceId_fkey";

-- DropForeignKey
ALTER TABLE "Evidence" DROP CONSTRAINT "Evidence_orderServiceId_fkey";

-- DropForeignKey
ALTER TABLE "Expense" DROP CONSTRAINT "Expense_orderServiceId_fkey";

-- DropForeignKey
ALTER TABLE "Invoice" DROP CONSTRAINT "Invoice_orderServiceId_fkey";

-- DropForeignKey
ALTER TABLE "ItemEstoque" DROP CONSTRAINT "ItemEstoque_localizacaoId_fkey";

-- DropForeignKey
ALTER TABLE "Lead" DROP CONSTRAINT "Lead_assignedTo_fkey";

-- DropForeignKey
ALTER TABLE "Lead" DROP CONSTRAINT "Lead_clientId_fkey";

-- DropForeignKey
ALTER TABLE "MovimentacaoEstoque" DROP CONSTRAINT "MovimentacaoEstoque_itemId_fkey";

-- DropForeignKey
ALTER TABLE "MovimentacaoEstoque" DROP CONSTRAINT "MovimentacaoEstoque_osId_fkey";

-- DropForeignKey
ALTER TABLE "MovimentacaoEstoque" DROP CONSTRAINT "MovimentacaoEstoque_usuarioId_fkey";

-- DropForeignKey
ALTER TABLE "Note" DROP CONSTRAINT "Note_leadId_fkey";

-- DropForeignKey
ALTER TABLE "Note" DROP CONSTRAINT "Note_orderServiceId_fkey";

-- DropForeignKey
ALTER TABLE "OrderInvoice" DROP CONSTRAINT "OrderInvoice_orderId_fkey";

-- DropForeignKey
ALTER TABLE "OrderPart" DROP CONSTRAINT "OrderPart_itemId_fkey";

-- DropForeignKey
ALTER TABLE "OrderPart" DROP CONSTRAINT "OrderPart_orderId_fkey";

-- DropForeignKey
ALTER TABLE "OrderPayment" DROP CONSTRAINT "OrderPayment_orderId_fkey";

-- DropForeignKey
ALTER TABLE "OrderServiceItem" DROP CONSTRAINT "OrderServiceItem_orderServiceId_fkey";

-- DropForeignKey
ALTER TABLE "OrderServiceItem" DROP CONSTRAINT "OrderServiceItem_serviceId_fkey";

-- DropForeignKey
ALTER TABLE "ReservaEstoque" DROP CONSTRAINT "ReservaEstoque_itemId_fkey";

-- DropForeignKey
ALTER TABLE "ReservaEstoque" DROP CONSTRAINT "ReservaEstoque_osId_fkey";

-- DropForeignKey
ALTER TABLE "ReservaEstoque" DROP CONSTRAINT "ReservaEstoque_usuarioId_fkey";

-- DropForeignKey
ALTER TABLE "StatusHistory" DROP CONSTRAINT "StatusHistory_orderServiceId_fkey";

-- DropForeignKey
ALTER TABLE "order_services" DROP CONSTRAINT "order_services_clientId_fkey";

-- DropForeignKey
ALTER TABLE "order_services" DROP CONSTRAINT "order_services_equipmentId_fkey";

-- DropForeignKey
ALTER TABLE "order_services" DROP CONSTRAINT "order_services_typeId_fkey";

-- DropForeignKey
ALTER TABLE "payments" DROP CONSTRAINT "payments_invoiceId_fkey";

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "notes" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- DropTable
DROP TABLE "Address";

-- DropTable
DROP TABLE "ChecklistItem";

-- DropTable
DROP TABLE "Contact";

-- DropTable
DROP TABLE "Equipment";

-- DropTable
DROP TABLE "EquipmentOnOrder";

-- DropTable
DROP TABLE "Evidence";

-- DropTable
DROP TABLE "Expense";

-- DropTable
DROP TABLE "FinancialConfig";

-- DropTable
DROP TABLE "Invoice";

-- DropTable
DROP TABLE "ItemEstoque";

-- DropTable
DROP TABLE "Lead";

-- DropTable
DROP TABLE "Localizacao";

-- DropTable
DROP TABLE "MovimentacaoEstoque";

-- DropTable
DROP TABLE "Note";

-- DropTable
DROP TABLE "OrderInvoice";

-- DropTable
DROP TABLE "OrderPart";

-- DropTable
DROP TABLE "OrderPayment";

-- DropTable
DROP TABLE "OrderServiceItem";

-- DropTable
DROP TABLE "OrderType";

-- DropTable
DROP TABLE "ReservaEstoque";

-- DropTable
DROP TABLE "Service";

-- DropTable
DROP TABLE "StatusHistory";

-- DropTable
DROP TABLE "SystemSetting";

-- CreateTable
CREATE TABLE "addresses" (
    "id" SERIAL NOT NULL,
    "street" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "complement" TEXT,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "zipCode" TEXT NOT NULL,
    "tag" TEXT,
    "clientId" INTEGER NOT NULL,

    CONSTRAINT "addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contacts" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "position" TEXT,
    "phone" TEXT,
    "clientId" INTEGER NOT NULL,

    CONSTRAINT "contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leads" (
    "id" SERIAL NOT NULL,
    "clientId" INTEGER,
    "status" "LeadStatus" NOT NULL DEFAULT 'NEW',
    "assignedTo" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notes" (
    "id" SERIAL NOT NULL,
    "text" TEXT NOT NULL,
    "leadId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "orderServiceId" INTEGER,

    CONSTRAINT "notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_types" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "checklistTemplate" JSONB,
    "description" TEXT,
    "safetyInfo" JSONB,

    CONSTRAINT "order_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checklist_items" (
    "id" SERIAL NOT NULL,
    "orderTypeId" INTEGER NOT NULL,
    "question" TEXT NOT NULL,
    "fieldType" "FieldType" NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment_on_orders" (
    "id" SERIAL NOT NULL,
    "orderServiceId" INTEGER NOT NULL,
    "equipmentId" INTEGER NOT NULL,

    CONSTRAINT "equipment_on_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "tipo" TEXT,
    "brand" TEXT,
    "model" TEXT,
    "serial" TEXT NOT NULL,
    "status" TEXT DEFAULT 'ACTIVE',
    "location" TEXT,
    "capacidade" TEXT,
    "divisao" TEXT,
    "anoFabricacao" INTEGER,
    "registroInmetro" TEXT,
    "dataAquisicao" TIMESTAMP(3),
    "valorCompra" DOUBLE PRECISION,
    "fotoUrl" TEXT,
    "ultimaCalibracao" TIMESTAMP(3),
    "proximaCalibracao" TIMESTAMP(3),
    "proximaManutencao" TIMESTAMP(3),
    "clientId" INTEGER NOT NULL,

    CONSTRAINT "equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evidences" (
    "id" SERIAL NOT NULL,
    "url" TEXT NOT NULL,
    "type" TEXT,
    "orderServiceId" INTEGER,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "uploadedBy" INTEGER,

    CONSTRAINT "evidences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "status_histories" (
    "id" SERIAL NOT NULL,
    "orderServiceId" INTEGER NOT NULL,
    "status" "OSStatus" NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changedBy" INTEGER,

    CONSTRAINT "status_histories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_estoques" (
    "id" SERIAL NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "sku" TEXT,
    "categoria" TEXT,
    "unidade" TEXT,
    "quantidade" INTEGER NOT NULL DEFAULT 0,
    "estoqueMinimo" INTEGER NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "localizacaoId" INTEGER,

    CONSTRAINT "item_estoques_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "localizacoes" (
    "id" SERIAL NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT,

    CONSTRAINT "localizacoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimentacao_estoques" (
    "id" SERIAL NOT NULL,
    "itemId" INTEGER NOT NULL,
    "tipo" TEXT NOT NULL,
    "quantidade" INTEGER NOT NULL,
    "usuarioId" INTEGER,
    "dataHora" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "observacao" TEXT,
    "osId" INTEGER,

    CONSTRAINT "movimentacao_estoques_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reserva_estoques" (
    "id" SERIAL NOT NULL,
    "itemId" INTEGER NOT NULL,
    "usuarioId" INTEGER NOT NULL,
    "osId" INTEGER,
    "quantidade" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "data" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reserva_estoques_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_settings" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "order_invoices" (
    "id" SERIAL NOT NULL,
    "orderId" INTEGER NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "issueDate" TIMESTAMP(3) NOT NULL,
    "hasNf" BOOLEAN NOT NULL DEFAULT false,
    "nfNumber" TEXT,
    "nfType" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_payments" (
    "id" SERIAL NOT NULL,
    "orderId" INTEGER NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "method" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_parts" (
    "id" SERIAL NOT NULL,
    "orderId" INTEGER NOT NULL,
    "itemId" INTEGER NOT NULL,
    "quantidade" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_parts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "services" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT,
    "price" DOUBLE PRECISION,
    "duration" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_service_items" (
    "id" SERIAL NOT NULL,
    "orderServiceId" INTEGER NOT NULL,
    "serviceId" INTEGER NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "unitPrice" DOUBLE PRECISION,
    "totalPrice" DOUBLE PRECISION,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_service_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" SERIAL NOT NULL,
    "orderServiceId" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "category" TEXT,
    "receiptUrl" TEXT,
    "registeredBy" INTEGER,
    "approved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" SERIAL NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "orderServiceId" INTEGER NOT NULL,
    "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "expensesTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "discount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total" DOUBLE PRECISION NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'rascunho',
    "paymentMethod" TEXT,
    "dueDate" TIMESTAMP(3),
    "nfeNumber" TEXT,
    "nfeStatus" TEXT,
    "nfeKey" TEXT,
    "nfeXml" TEXT,
    "danfeUrl" TEXT,
    "protocolNumber" TEXT,
    "nfeEmittedAt" TIMESTAMP(3),
    "pixQrCode" TEXT,
    "pixUrl" TEXT,
    "pixExpiresAt" TIMESTAMP(3),
    "amountPaid" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "paidAt" TIMESTAMP(3),
    "paymentProofUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_configs" (
    "id" SERIAL NOT NULL,
    "companyName" TEXT NOT NULL,
    "companyDocument" TEXT NOT NULL,
    "companyIE" TEXT,
    "companyState" TEXT NOT NULL,
    "taxRegime" TEXT NOT NULL,
    "nfeProvider" TEXT NOT NULL,
    "nfeEnv" TEXT NOT NULL,
    "pixProvider" TEXT,
    "pixKey" TEXT,
    "certificatePath" TEXT,
    "certificatePass" TEXT,
    "apiKey" TEXT,
    "apiSecret" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "financial_configs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "order_types_name_key" ON "order_types"("name");

-- CreateIndex
CREATE UNIQUE INDEX "equipment_on_orders_orderServiceId_equipmentId_key" ON "equipment_on_orders"("orderServiceId", "equipmentId");

-- CreateIndex
CREATE UNIQUE INDEX "item_estoques_sku_key" ON "item_estoques"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "order_service_items_orderServiceId_serviceId_key" ON "order_service_items"("orderServiceId", "serviceId");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_invoiceNumber_key" ON "invoices"("invoiceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_nfeNumber_key" ON "invoices"("nfeNumber");

-- CreateIndex
CREATE INDEX "invoices_orderServiceId_idx" ON "invoices"("orderServiceId");

-- CreateIndex
CREATE INDEX "invoices_status_idx" ON "invoices"("status");

-- CreateIndex
CREATE INDEX "invoices_dueDate_idx" ON "invoices"("dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "financial_configs_companyDocument_key" ON "financial_configs"("companyDocument");

-- CreateIndex
CREATE INDEX "payments_invoiceId_idx" ON "payments"("invoiceId");

-- AddForeignKey
ALTER TABLE "CommissionPayment" ADD CONSTRAINT "CommissionPayment_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "addresses" ADD CONSTRAINT "addresses_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_assignedTo_fkey" FOREIGN KEY ("assignedTo") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "order_services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_items" ADD CONSTRAINT "checklist_items_orderTypeId_fkey" FOREIGN KEY ("orderTypeId") REFERENCES "order_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_services" ADD CONSTRAINT "order_services_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "order_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_services" ADD CONSTRAINT "order_services_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_services" ADD CONSTRAINT "order_services_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "equipment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_on_orders" ADD CONSTRAINT "equipment_on_orders_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "order_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_on_orders" ADD CONSTRAINT "equipment_on_orders_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "equipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidences" ADD CONSTRAINT "evidences_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "order_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_histories" ADD CONSTRAINT "status_histories_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "order_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_estoques" ADD CONSTRAINT "item_estoques_localizacaoId_fkey" FOREIGN KEY ("localizacaoId") REFERENCES "localizacoes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacao_estoques" ADD CONSTRAINT "movimentacao_estoques_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "item_estoques"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacao_estoques" ADD CONSTRAINT "movimentacao_estoques_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacao_estoques" ADD CONSTRAINT "movimentacao_estoques_osId_fkey" FOREIGN KEY ("osId") REFERENCES "order_services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reserva_estoques" ADD CONSTRAINT "reserva_estoques_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "item_estoques"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reserva_estoques" ADD CONSTRAINT "reserva_estoques_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reserva_estoques" ADD CONSTRAINT "reserva_estoques_osId_fkey" FOREIGN KEY ("osId") REFERENCES "order_services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_invoices" ADD CONSTRAINT "order_invoices_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "order_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_payments" ADD CONSTRAINT "order_payments_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "order_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_parts" ADD CONSTRAINT "order_parts_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "order_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_parts" ADD CONSTRAINT "order_parts_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "item_estoques"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_service_items" ADD CONSTRAINT "order_service_items_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "order_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_service_items" ADD CONSTRAINT "order_service_items_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "order_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "order_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
