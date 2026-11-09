CREATE TABLE "platform_tenant_audit" (
  "id" SERIAL PRIMARY KEY,
  "tenantId" INTEGER NOT NULL REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "actor" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "previous" JSONB,
  "next" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "platform_tenant_audit_tenantId_createdAt_id_idx"
  ON "platform_tenant_audit" ("tenantId", "createdAt", "id");
