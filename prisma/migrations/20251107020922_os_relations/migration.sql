/*
  Warnings:

  - A unique constraint covering the columns `[number]` on the table `OrderService` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `description` to the `OrderService` table without a default value. This is not possible if the table is not empty.
  - Added the required column `number` to the `OrderService` table without a default value. This is not possible if the table is not empty.
  - Added the required column `updatedAt` to the `OrderService` table without a default value. This is not possible if the table is not empty.

*/
-- AlterEnum
ALTER TYPE "OSStatus" ADD VALUE 'PENDING';

-- AlterTable
ALTER TABLE "Note" ADD COLUMN     "orderServiceId" INTEGER;

-- AlterTable
ALTER TABLE "OrderService" ADD COLUMN     "assignedTo" INTEGER,
ADD COLUMN     "billingValue" DOUBLE PRECISION,
ADD COLUMN     "checklist" TEXT,
ADD COLUMN     "closedAt" TIMESTAMP(3),
ADD COLUMN     "closedBy" INTEGER,
ADD COLUMN     "contractId" INTEGER,
ADD COLUMN     "description" TEXT NOT NULL,
ADD COLUMN     "entryCondition" TEXT,
ADD COLUMN     "equipmentId" INTEGER,
ADD COLUMN     "number" TEXT NOT NULL,
ADD COLUMN     "pendingReason" TEXT,
ADD COLUMN     "report" TEXT,
ADD COLUMN     "scheduledFor" TIMESTAMP(3),
ADD COLUMN     "slaDeadline" TIMESTAMP(3),
ADD COLUMN     "unit" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- CreateTable
CREATE TABLE "EquipmentOnOrder" (
    "id" SERIAL NOT NULL,
    "orderServiceId" INTEGER NOT NULL,
    "equipmentId" INTEGER NOT NULL,

    CONSTRAINT "EquipmentOnOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Equipment" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "serial" TEXT NOT NULL,
    "brand" TEXT,
    "model" TEXT,
    "inmetro" TEXT,
    "clientId" INTEGER NOT NULL,

    CONSTRAINT "Equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Evidence" (
    "id" SERIAL NOT NULL,
    "url" TEXT NOT NULL,
    "orderServiceId" INTEGER,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "uploadedBy" INTEGER,

    CONSTRAINT "Evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StatusHistory" (
    "id" SERIAL NOT NULL,
    "orderServiceId" INTEGER NOT NULL,
    "status" "OSStatus" NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changedBy" INTEGER,

    CONSTRAINT "StatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrderService_number_key" ON "OrderService"("number");

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "OrderService"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderService" ADD CONSTRAINT "OrderService_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderService" ADD CONSTRAINT "OrderService_assignedTo_fkey" FOREIGN KEY ("assignedTo") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentOnOrder" ADD CONSTRAINT "EquipmentOnOrder_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "OrderService"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentOnOrder" ADD CONSTRAINT "EquipmentOnOrder_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evidence" ADD CONSTRAINT "Evidence_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "OrderService"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatusHistory" ADD CONSTRAINT "StatusHistory_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "OrderService"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
