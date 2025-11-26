-- AlterTable
ALTER TABLE "User" ADD COLUMN     "commissionFixed" DOUBLE PRECISION,
ADD COLUMN     "commissionPercent" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "CommissionPayment" (
    "id" SERIAL NOT NULL,
    "technicianId" INTEGER NOT NULL,
    "orderServiceId" INTEGER,
    "amount" DOUBLE PRECISION NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,

    CONSTRAINT "CommissionPayment_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "CommissionPayment" ADD CONSTRAINT "CommissionPayment_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommissionPayment" ADD CONSTRAINT "CommissionPayment_orderServiceId_fkey" FOREIGN KEY ("orderServiceId") REFERENCES "OrderService"("id") ON DELETE SET NULL ON UPDATE CASCADE;
