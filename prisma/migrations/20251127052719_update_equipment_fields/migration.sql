/*
  Warnings:

  - You are about to drop the column `inmetro` on the `Equipment` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "Equipment" DROP COLUMN "inmetro",
ADD COLUMN     "anoFabricacao" INTEGER,
ADD COLUMN     "capacidade" TEXT,
ADD COLUMN     "dataAquisicao" TIMESTAMP(3),
ADD COLUMN     "divisao" TEXT,
ADD COLUMN     "fotoUrl" TEXT,
ADD COLUMN     "proximaCalibracao" TIMESTAMP(3),
ADD COLUMN     "proximaManutencao" TIMESTAMP(3),
ADD COLUMN     "registroInmetro" TEXT,
ADD COLUMN     "status" TEXT DEFAULT 'ACTIVE',
ADD COLUMN     "tipo" TEXT,
ADD COLUMN     "ultimaCalibracao" TIMESTAMP(3),
ADD COLUMN     "valorCompra" DOUBLE PRECISION;
