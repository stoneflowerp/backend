/*
  Warnings:

  - You are about to drop the column `data` on the `reserva_estoques` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[tenantId,name]` on the table `services` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `updatedAt` to the `expenses` table without a default value. This is not possible if the table is not empty.
  - Added the required column `updatedAt` to the `order_service_items` table without a default value. This is not possible if the table is not empty.
  - Added the required column `atualizadoEm` to the `reserva_estoques` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `services` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "commission_payments" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "registeredBy" INTEGER;

-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedBy" INTEGER,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- AlterTable
ALTER TABLE "order_invoices" ADD COLUMN     "registeredBy" INTEGER;

-- AlterTable
ALTER TABLE "order_payments" ADD COLUMN     "registeredBy" INTEGER;

-- AlterTable
ALTER TABLE "order_service_items" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- AlterTable
ALTER TABLE "reserva_estoques" DROP COLUMN "data",
ADD COLUMN     "atualizadoEm" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "services" ADD COLUMN     "tenantId" INTEGER NOT NULL;

-- CreateIndex
CREATE INDEX "services_tenantId_idx" ON "services"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "services_tenantId_name_key" ON "services"("tenantId", "name");

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_registeredBy_fkey" FOREIGN KEY ("registeredBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
