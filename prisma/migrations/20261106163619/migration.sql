/*
  Warnings:

  - The values [ATIVO,INATIVO,SUSPENSO,CANCELADO] on the enum `TenantStatus` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "TenantStatus_new" AS ENUM ('TRIAL', 'ACTIVE', 'OVERDUE', 'BLOCKED');
ALTER TABLE "public"."tenants" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "tenants" ALTER COLUMN "status" TYPE "TenantStatus_new" USING ("status"::text::"TenantStatus_new");
ALTER TYPE "TenantStatus" RENAME TO "TenantStatus_old";
ALTER TYPE "TenantStatus_new" RENAME TO "TenantStatus";
DROP TYPE "public"."TenantStatus_old";
ALTER TABLE "tenants" ALTER COLUMN "status" SET DEFAULT 'TRIAL';
COMMIT;

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "currentPeriodEnd" TIMESTAMP(3),
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "lastPaymentAt" TIMESTAMP(3),
ADD COLUMN     "monthlyPrice" DOUBLE PRECISION,
ADD COLUMN     "plan" TEXT,
ADD COLUMN     "trialEndsAt" TIMESTAMP(3),
ALTER COLUMN "status" SET DEFAULT 'TRIAL';
