-- Additive indexes for bounded lists, availability checks and OS operations.
CREATE INDEX "clients_tenantId_name_id_idx" ON "clients" ("tenantId", "name", "id");
CREATE INDEX "users_tenantId_name_id_idx" ON "users" ("tenantId", "name", "id");
CREATE INDEX "services_tenantId_name_id_idx" ON "services" ("tenantId", "name", "id");
CREATE INDEX "equipment_tenantId_name_id_idx" ON "equipment" ("tenantId", "name", "id");
CREATE INDEX "order_services_tenantId_createdAt_id_idx" ON "order_services" ("tenantId", "createdAt", "id");
CREATE INDEX "order_services_tenantId_status_createdAt_idx" ON "order_services" ("tenantId", "status", "createdAt");
CREATE INDEX "item_estoques_tenantId_nome_id_idx" ON "item_estoques" ("tenantId", "nome", "id");
CREATE INDEX "localizacoes_tenantId_nome_id_idx" ON "localizacoes" ("tenantId", "nome", "id");
CREATE INDEX "movimentacao_estoques_itemId_dataHora_id_idx" ON "movimentacao_estoques" ("itemId", "dataHora", "id");
CREATE INDEX "reserva_estoques_itemId_status_idx" ON "reserva_estoques" ("itemId", "status");
CREATE INDEX "reserva_estoques_osId_status_idx" ON "reserva_estoques" ("osId", "status");
CREATE INDEX "invoices_tenantId_createdAt_id_idx" ON "invoices" ("tenantId", "createdAt", "id");
CREATE INDEX "order_parts_orderId_itemId_idx" ON "order_parts" ("orderId", "itemId");
CREATE INDEX "order_invoices_orderId_issueDate_id_idx" ON "order_invoices" ("orderId", "issueDate", "id");
CREATE INDEX "order_payments_orderId_paidAt_id_idx" ON "order_payments" ("orderId", "paidAt", "id");
