/*
  Warnings:

  - You are about to drop the column `anoFabricacao` on the `equipment` table. All the data in the column will be lost.
  - You are about to drop the column `capacidade` on the `equipment` table. All the data in the column will be lost.
  - You are about to drop the column `divisao` on the `equipment` table. All the data in the column will be lost.
  - You are about to drop the column `proximaCalibracao` on the `equipment` table. All the data in the column will be lost.
  - You are about to drop the column `proximaManutencao` on the `equipment` table. All the data in the column will be lost.
  - You are about to drop the column `registroInmetro` on the `equipment` table. All the data in the column will be lost.
  - You are about to drop the column `ultimaCalibracao` on the `equipment` table. All the data in the column will be lost.
  - Added the required column `imei` to the `equipment` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "equipment" DROP COLUMN "anoFabricacao",
DROP COLUMN "capacidade",
DROP COLUMN "divisao",
DROP COLUMN "proximaCalibracao",
DROP COLUMN "proximaManutencao",
DROP COLUMN "registroInmetro",
DROP COLUMN "ultimaCalibracao",
ADD COLUMN     "imei" TEXT NOT NULL;
