CREATE TABLE "nfse_documents" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "invoiceId" INTEGER NOT NULL REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "environment" INTEGER NOT NULL CHECK ("environment" IN (1, 2)),
    "status" TEXT NOT NULL CHECK ("status" IN ('PENDING', 'REJECTED', 'AUTHORIZED', 'LINKED')),
    "dpsId" TEXT,
    "accessKey" TEXT,
    "number" TEXT,
    "xml" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    UNIQUE ("invoiceId", "environment"),
    UNIQUE ("environment", "accessKey"),
    UNIQUE ("environment", "dpsId")
);
