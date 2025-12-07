/*
  Warnings:

  - You are about to drop the column `localDestinoId` on the `MovimentacaoEstoque` table. All the data in the column will be lost.
  - You are about to drop the column `localOrigemId` on the `MovimentacaoEstoque` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[orderServiceId,equipmentId]` on the table `EquipmentOnOrder` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[invoiceNumber]` on the table `Invoice` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[nfeNumber]` on the table `Invoice` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[orderServiceId,serviceId]` on the table `OrderServiceItem` will be added. If there are existing duplicate values, this will fail.
  - Made the column `invoiceNumber` on table `Invoice` required. This step will fail if there are existing NULL values in that column.
  - Made the column `discount` on table `Invoice` required. This step will fail if there are existing NULL values in that column.

*/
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
ALTER TABLE "MovimentacaoEstoque" DROP CONSTRAINT "MovimentacaoEstoque_itemId_fkey";

-- DropForeignKey
ALTER TABLE "MovimentacaoEstoque" DROP CONSTRAINT "MovimentacaoEstoque_osId_fkey";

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

-- DropIndex
DROP INDEX "Invoice_orderServiceId_key";

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "amountPaid" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "danfeUrl" TEXT,
ADD COLUMN     "nfeEmittedAt" TIMESTAMP(3),
ADD COLUMN     "nfeKey" TEXT,
ADD COLUMN     "nfeNumber" TEXT,
ADD COLUMN     "nfeStatus" TEXT,
ADD COLUMN     "nfeXml" TEXT,
ADD COLUMN     "paidAt" TIMESTAMP(3),
ADD COLUMN     "paymentProofUrl" TEXT,
ADD COLUMN     "pixExpiresAt" TIMESTAMP(3),
ADD COLUMN     "pixQrCode" TEXT,
ADD COLUMN     "pixUrl" TEXT,
ALTER COLUMN "invoiceNumber" SET NOT NULL,
ALTER COLUMN "subtotal" DROP DEFAULT,
ALTER COLUMN "taxRate" DROP DEFAULT,
ALTER COLUMN "taxAmount" DROP DEFAULT,
ALTER COLUMN "discount" SET NOT NULL,
ALTER COLUMN "total" DROP DEFAULT;

-- AlterTable
ALTER TABLE "MovimentacaoEstoque" DROP COLUMN "localDestinoId",
DROP COLUMN "localOrigemId";

-- AlterTable
ALTER TABLE "OrderService" ADD COLUMN     "nfeStatus" TEXT;

-- CreateTable
CREATE TABLE "FinancialConfig" (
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

    CONSTRAINT "FinancialConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EquipmentOnOrder_orderServiceId_equipmentId_key" ON "EquipmentOnOrder"("orderServiceId", "equipmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_invoiceNumber_key" ON "Invoice"("invoiceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_nfeNumber_key" ON "Invoice"("nfeNumber");

-- CreateIndex
CREATE INDEX "Invoice_orderServiceId_idx" ON "Invoice"("orderServiceId");

-- CreateIndex
CREATE INDEX "OrderService_clientId_idx" ON "OrderService"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderServiceItem_orderServiceId_serviceId_key" ON "OrderServiceItem"("orderServiceId", "serviceId");

-- AddForeignKey
ALTER TABLE "EquipmentOnOrder" ADD CONSTRAINT "EquipmentOnOrder_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "OrderService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentOnOrder" ADD CONSTRAINT "EquipmentOnOrder_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evidence" ADD CONSTRAINT "Evidence_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "OrderService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatusHistory" ADD CONSTRAINT "StatusHistory_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "OrderService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimentacaoEstoque" ADD CONSTRAINT "MovimentacaoEstoque_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ItemEstoque"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimentacaoEstoque" ADD CONSTRAINT "MovimentacaoEstoque_osId_fkey" FOREIGN KEY ("osId") REFERENCES "OrderService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReservaEstoque" ADD CONSTRAINT "ReservaEstoque_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ItemEstoque"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReservaEstoque" ADD CONSTRAINT "ReservaEstoque_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReservaEstoque" ADD CONSTRAINT "ReservaEstoque_osId_fkey" FOREIGN KEY ("osId") REFERENCES "OrderService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderInvoice" ADD CONSTRAINT "OrderInvoice_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "OrderService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderPayment" ADD CONSTRAINT "OrderPayment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "OrderService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderPart" ADD CONSTRAINT "OrderPart_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "OrderService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderPart" ADD CONSTRAINT "OrderPart_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ItemEstoque"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderServiceItem" ADD CONSTRAINT "OrderServiceItem_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "OrderService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderServiceItem" ADD CONSTRAINT "OrderServiceItem_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "OrderService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "OrderService"("id") ON DELETE CASCADE ON UPDATE CASCADE;
