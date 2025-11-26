/*
  Warnings:

  - The `localDestinoId` column on the `MovimentacaoEstoque` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `localOrigemId` column on the `MovimentacaoEstoque` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- AlterTable
ALTER TABLE "MovimentacaoEstoque" DROP COLUMN "localDestinoId",
ADD COLUMN     "localDestinoId" INTEGER,
DROP COLUMN "localOrigemId",
ADD COLUMN     "localOrigemId" INTEGER;
