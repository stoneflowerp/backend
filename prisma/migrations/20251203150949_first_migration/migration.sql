/*
  Warnings:

  - You are about to drop the column `amountPaid` on the `invoices` table. All the data in the column will be lost.
  - You are about to drop the column `paidAt` on the `invoices` table. All the data in the column will be lost.
  - You are about to drop the column `paymentProofUrl` on the `invoices` table. All the data in the column will be lost.
  - You are about to drop the column `pixExpiresAt` on the `invoices` table. All the data in the column will be lost.
  - You are about to drop the column `pixUrl` on the `invoices` table. All the data in the column will be lost.
  - The primary key for the `system_settings` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - You are about to drop the `CommissionPayment` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `User` table. If the table is not empty, all the data it contains will be lost.
  - A unique constraint covering the columns `[tenantId,documento]` on the table `clients` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId,serial]` on the table `equipment` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId]` on the table `financial_configs` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId,sku]` on the table `item_estoques` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId,nome]` on the table `localizacoes` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId,number]` on the table `order_services` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId,name]` on the table `order_types` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId,key]` on the table `system_settings` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `tenantId` to the `clients` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `equipment` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `financial_configs` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `invoices` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `item_estoques` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `leads` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `localizacoes` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `order_services` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `order_types` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `system_settings` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "TenantStatus" AS ENUM ('ATIVO', 'INATIVO', 'SUSPENSO', 'CANCELADO');

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'TENANT_ADMIN';

-- DropForeignKey
ALTER TABLE "CommissionPayment" DROP CONSTRAINT "CommissionPayment_orderServiceId_fkey";

-- DropForeignKey
ALTER TABLE "CommissionPayment" DROP CONSTRAINT "CommissionPayment_technicianId_fkey";

-- DropForeignKey
ALTER TABLE "leads" DROP CONSTRAINT "leads_assignedTo_fkey";

-- DropForeignKey
ALTER TABLE "movimentacao_estoques" DROP CONSTRAINT "movimentacao_estoques_usuarioId_fkey";

-- DropForeignKey
ALTER TABLE "order_services" DROP CONSTRAINT "order_services_assignedTo_fkey";

-- DropForeignKey
ALTER TABLE "reserva_estoques" DROP CONSTRAINT "reserva_estoques_usuarioId_fkey";

-- DropIndex
DROP INDEX "financial_configs_companyDocument_key";

-- DropIndex
DROP INDEX "invoices_dueDate_idx";

-- DropIndex
DROP INDEX "invoices_invoiceNumber_key";

-- DropIndex
DROP INDEX "invoices_orderServiceId_idx";

-- DropIndex
DROP INDEX "item_estoques_sku_key";

-- DropIndex
DROP INDEX "order_services_number_key";

-- DropIndex
DROP INDEX "order_types_name_key";

-- AlterTable
ALTER TABLE "clients" ADD COLUMN     "tenantId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "equipment" ADD COLUMN     "tenantId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "financial_configs" ADD COLUMN     "tenantId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "invoices" DROP COLUMN "amountPaid",
DROP COLUMN "paidAt",
DROP COLUMN "paymentProofUrl",
DROP COLUMN "pixExpiresAt",
DROP COLUMN "pixUrl",
ADD COLUMN     "pixCopiaCola" TEXT,
ADD COLUMN     "pixTxid" TEXT,
ADD COLUMN     "tenantId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "item_estoques" ADD COLUMN     "tenantId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "leads" ADD COLUMN     "tenantId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "localizacoes" ADD COLUMN     "tenantId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "order_services" ADD COLUMN     "tenantId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "order_types" ADD COLUMN     "tenantId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "system_settings" DROP CONSTRAINT "system_settings_pkey",
ADD COLUMN     "id" SERIAL NOT NULL,
ADD COLUMN     "tenantId" TEXT NOT NULL,
ADD CONSTRAINT "system_settings_pkey" PRIMARY KEY ("id");

-- DropTable
DROP TABLE "CommissionPayment";

-- DropTable
DROP TABLE "User";

-- CreateTable
CREATE TABLE "tenants" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "subdomain" TEXT,
    "domain" TEXT,
    "status" "TenantStatus" NOT NULL DEFAULT 'ATIVO',
    "companyName" TEXT NOT NULL,
    "companyDocument" TEXT NOT NULL,
    "companyPhone" TEXT,
    "companyEmail" TEXT,
    "timezone" TEXT DEFAULT 'America/Sao_Paulo',
    "language" TEXT DEFAULT 'pt-BR',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" SERIAL NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'USER',
    "status" TEXT NOT NULL DEFAULT 'Ativo',
    "commissionPercent" DOUBLE PRECISION,
    "commissionFixed" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_payments" (
    "id" SERIAL NOT NULL,
    "technicianId" INTEGER NOT NULL,
    "orderServiceId" INTEGER,
    "amount" DOUBLE PRECISION NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,

    CONSTRAINT "commission_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenants_name_key" ON "tenants"("name");

-- CreateIndex
CREATE UNIQUE INDEX "tenants_subdomain_key" ON "tenants"("subdomain");

-- CreateIndex
CREATE UNIQUE INDEX "tenants_domain_key" ON "tenants"("domain");

-- CreateIndex
CREATE UNIQUE INDEX "tenants_companyDocument_key" ON "tenants"("companyDocument");

-- CreateIndex
CREATE INDEX "tenants_subdomain_idx" ON "tenants"("subdomain");

-- CreateIndex
CREATE INDEX "tenants_domain_idx" ON "tenants"("domain");

-- CreateIndex
CREATE INDEX "users_tenantId_idx" ON "users"("tenantId");

-- CreateIndex
CREATE INDEX "users_role_idx" ON "users"("role");

-- CreateIndex
CREATE UNIQUE INDEX "users_tenantId_email_key" ON "users"("tenantId", "email");

-- CreateIndex
CREATE INDEX "clients_tenantId_idx" ON "clients"("tenantId");

-- CreateIndex
CREATE INDEX "clients_status_idx" ON "clients"("status");

-- CreateIndex
CREATE UNIQUE INDEX "clients_tenantId_documento_key" ON "clients"("tenantId", "documento");

-- CreateIndex
CREATE INDEX "equipment_tenantId_idx" ON "equipment"("tenantId");

-- CreateIndex
CREATE INDEX "equipment_clientId_idx" ON "equipment"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "equipment_tenantId_serial_key" ON "equipment"("tenantId", "serial");

-- CreateIndex
CREATE UNIQUE INDEX "financial_configs_tenantId_key" ON "financial_configs"("tenantId");

-- CreateIndex
CREATE INDEX "invoices_tenantId_idx" ON "invoices"("tenantId");

-- CreateIndex
CREATE INDEX "item_estoques_tenantId_idx" ON "item_estoques"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "item_estoques_tenantId_sku_key" ON "item_estoques"("tenantId", "sku");

-- CreateIndex
CREATE INDEX "leads_tenantId_idx" ON "leads"("tenantId");

-- CreateIndex
CREATE INDEX "leads_status_idx" ON "leads"("status");

-- CreateIndex
CREATE INDEX "localizacoes_tenantId_idx" ON "localizacoes"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "localizacoes_tenantId_nome_key" ON "localizacoes"("tenantId", "nome");

-- CreateIndex
CREATE INDEX "order_services_tenantId_idx" ON "order_services"("tenantId");

-- CreateIndex
CREATE INDEX "order_services_status_idx" ON "order_services"("status");

-- CreateIndex
CREATE UNIQUE INDEX "order_services_tenantId_number_key" ON "order_services"("tenantId", "number");

-- CreateIndex
CREATE INDEX "order_types_tenantId_idx" ON "order_types"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "order_types_tenantId_name_key" ON "order_types"("tenantId", "name");

-- CreateIndex
CREATE INDEX "system_settings_tenantId_idx" ON "system_settings"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "system_settings_tenantId_key_key" ON "system_settings"("tenantId", "key");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_payments" ADD CONSTRAINT "commission_payments_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_payments" ADD CONSTRAINT "commission_payments_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "order_services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clients" ADD CONSTRAINT "clients_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_assignedTo_fkey" FOREIGN KEY ("assignedTo") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_types" ADD CONSTRAINT "order_types_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_services" ADD CONSTRAINT "order_services_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_services" ADD CONSTRAINT "order_services_assignedTo_fkey" FOREIGN KEY ("assignedTo") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_estoques" ADD CONSTRAINT "item_estoques_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "localizacoes" ADD CONSTRAINT "localizacoes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacao_estoques" ADD CONSTRAINT "movimentacao_estoques_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reserva_estoques" ADD CONSTRAINT "reserva_estoques_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_configs" ADD CONSTRAINT "financial_configs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
