/*
  Warnings:

  - You are about to drop the column `Status` on the `User` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "User" DROP COLUMN "Status",
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'Ativo';
