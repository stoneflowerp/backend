/*
  Warnings:

  - You are about to drop the column `serial` on the `equipment` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[tenantId,imei]` on the table `equipment` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "equipment_tenantId_serial_key";

-- AlterTable
ALTER TABLE "equipment" DROP COLUMN "serial";

-- CreateIndex
CREATE UNIQUE INDEX "equipment_tenantId_imei_key" ON "equipment"("tenantId", "imei");
