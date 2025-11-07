/*
  Warnings:

  - Added the required column `updatedAt` to the `Client` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "TipoPessoa" AS ENUM ('PF', 'PJ');

-- CreateEnum
CREATE TYPE "Status" AS ENUM ('ATIVO', 'INATIVO', 'BLOQUEADO');

-- CreateEnum
CREATE TYPE "Origem" AS ENUM ('INDICACAO', 'SITE', 'FEIRA', 'REDE_SOCIAL', 'OUTROS');

-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "dateOfBirth" TIMESTAMP(3),
ADD COLUMN     "documento" TEXT,
ADD COLUMN     "inscEstadual" TEXT,
ADD COLUMN     "nomeFantasia" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "origem" "Origem",
ADD COLUMN     "razaoSocial" TEXT,
ADD COLUMN     "segmento" TEXT,
ADD COLUMN     "status" "Status" NOT NULL DEFAULT 'ATIVO',
ADD COLUMN     "tipoPessoa" "TipoPessoa" NOT NULL DEFAULT 'PJ',
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "updatedBy" INTEGER;

-- CreateTable
CREATE TABLE "Address" (
    "id" SERIAL NOT NULL,
    "street" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "complement" TEXT,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "zipCode" TEXT NOT NULL,
    "tag" TEXT,
    "clientId" INTEGER NOT NULL,

    CONSTRAINT "Address_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contact" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "position" TEXT,
    "phone" TEXT,
    "clientId" INTEGER NOT NULL,

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "Address" ADD CONSTRAINT "Address_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
