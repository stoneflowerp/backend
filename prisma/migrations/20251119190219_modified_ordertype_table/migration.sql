/*
  Warnings:

  - Added the required column `checklistTemplate` to the `OrderType` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "OrderType" ADD COLUMN     "checklistTemplate" JSONB NOT NULL;
