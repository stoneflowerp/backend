/*
  Warnings:

  - Made the column `score` on table `leads` required. This step will fail if there are existing NULL values in that column.
  - Made the column `scoreBand` on table `leads` required. This step will fail if there are existing NULL values in that column.

*/
-- DropIndex
DROP INDEX "leads_status_idx";

-- DropIndex
DROP INDEX "leads_tenantId_idx";

-- AlterTable
ALTER TABLE "leads" ADD COLUMN     "contactCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "email" TEXT,
ADD COLUMN     "lastContactAt" TIMESTAMP(3),
ADD COLUMN     "nextActionDate" TIMESTAMP(3),
ADD COLUMN     "nextActionReason" TEXT,
ADD COLUMN     "nextActionType" TEXT,
ADD COLUMN     "origem" TEXT,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "segmento" TEXT,
ADD COLUMN     "ticketPotencial" DOUBLE PRECISION,
ALTER COLUMN "score" SET NOT NULL,
ALTER COLUMN "scoreBand" SET NOT NULL,
ALTER COLUMN "scoreBand" SET DEFAULT 'media';
