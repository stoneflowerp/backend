CREATE TABLE "commercial_signups" (
  "id" TEXT PRIMARY KEY,
  "tenantId" INTEGER UNIQUE REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "companyDocument" TEXT NOT NULL,
  "openDocument" TEXT UNIQUE,
  "companyName" TEXT,
  "adminName" TEXT,
  "adminEmail" TEXT,
  "passwordHash" TEXT,
  "priceCents" INTEGER NOT NULL CHECK ("priceCents" > 0),
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "checkoutId" TEXT UNIQUE,
  "subscriptionId" TEXT UNIQUE,
  "canceledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "commercial_charges" (
  "id" TEXT PRIMARY KEY,
  "signupId" TEXT NOT NULL REFERENCES "commercial_signups"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "valueCents" INTEGER NOT NULL,
  "dueDate" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "invoiceUrl" TEXT
);
CREATE INDEX "commercial_charges_signupId_state_dueDate_idx"
  ON "commercial_charges" ("signupId", "state", "dueDate");

CREATE TABLE "commercial_webhook_events" (
  "id" TEXT PRIMARY KEY,
  "kind" TEXT NOT NULL,
  "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
