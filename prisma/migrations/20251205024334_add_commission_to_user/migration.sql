-- AlterTable
ALTER TABLE "users" ADD COLUMN     "commissionFixed" DOUBLE PRECISION DEFAULT 0,
ADD COLUMN     "commissionPercent" DOUBLE PRECISION DEFAULT 0;
