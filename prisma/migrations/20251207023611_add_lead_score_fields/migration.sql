-- AlterTable
ALTER TABLE "leads" ADD COLUMN     "score" INTEGER DEFAULT 0,
ADD COLUMN     "scoreBand" TEXT,
ADD COLUMN     "scoreReason" TEXT,
ADD COLUMN     "scoredAt" TIMESTAMP(3);
