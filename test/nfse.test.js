const assert = require("node:assert/strict");
const test = require("node:test");
const { generateKeyPairSync } = require("node:crypto");
const { createService } = require("../src/modules/nfse/service");

const issuer = "11222333000181";
const customer = "52998224725";
const key = "3550308" + "12" + issuer + "0".repeat(27);
const dpsId = "DPS35503082" + issuer + "00021" + "000000000000001";
const noteXml = (environment, receiver = customer) =>
  `<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.01">
     <infNFSe Id="NFS${key}">
       <nNFSe>1</nNFSe><cStat>100</cStat><emit><CNPJ>${issuer}</CNPJ></emit>
       <DPS><infDPS Id="${dpsId}"><tpAmb>${environment}</tpAmb>
         <prest><CNPJ>${issuer}</CNPJ></prest><toma><CPF>${receiver}</CPF></toma>
       </infDPS></DPS>
     </infNFSe>
   </NFSe>`;

function fixture() {
  const docs = new Map();
  const row = {
    id: 10, tenantId: 7, status: "emitida", total: 150, subtotal: 150,
    taxAmount: 0, discount: 0, expensesTotal: 0,
    tenant: { companyDocument: "11.222.333/0001-81", companyName: "Assistência" },
    orderService: { tenantId: 7, description: "Reparo", client: { documento: customer, name: "Cliente" } },
  };
  const project = (value, select) => value && select
    ? Object.fromEntries(Object.keys(select).map(field => [field, value[field]]))
    : value;
  const db = {
    $queryRaw: async () => [],
    $transaction: fn => fn(db),
    invoice: {
      findFirst: async ({ where, include }) => {
        if (where.id !== row.id || where.tenantId !== row.tenantId ||
            where.orderService.tenantId !== row.orderService.tenantId) return null;
        return {
          ...row,
          nfseDocuments: [...docs.values()].map(doc => project(doc, include.nfseDocuments.select)),
        };
      },
    },
    nfseDocument: {
      findUnique: async ({ where, select }) => project(docs.get(where.invoiceId_environment.environment), select),
      upsert: async ({ where, create, update, select }) => {
        const env = where.invoiceId_environment.environment;
        const saved = docs.has(env) ? { ...docs.get(env), ...update } : { id: 1, ...create };
        docs.set(env, { ...saved, updatedAt: new Date() });
        return project(docs.get(env), select);
      },
      update: async ({ data, select }) => {
        Object.assign(docs.get(2), data, { updatedAt: new Date() });
        return project(docs.get(2), select);
      },
      updateMany: async ({ where, data }) => {
        const doc = docs.get(where.environment);
        if (doc?.status === where.status && doc?.dpsId === where.dpsId) {
          Object.assign(doc, data);
          return { count: 1 };
        }
        return { count: 0 };
      },
    },
  };
  return { db, docs };
}

test("portal XML linking validates tenant, customer, environment and rejects XML entities", async () => {
  const { db, docs } = fixture();
  const service = createService(db);
  await assert.rejects(service.link(8, 10, noteXml(1)), { status: 404 });
  await assert.rejects(service.link(7, 10, noteXml(1, "12345678901")), { status: 400 });
  await assert.rejects(service.link(7, 10, noteXml(2)), { status: 400 });
  await assert.rejects(service.link(7, 10, "<!DOCTYPE NFSe>" + noteXml(1)), { status: 400 });
  assert.equal(docs.size, 0);
  const linked = await service.link(7, 10, noteXml(1));
  assert.equal(linked.status, "LINKED");
  assert.equal(linked.accessKey, key);
  assert.equal(linked.xml, undefined);
  assert.deepEqual(await service.link(7, 10, noteXml(1)), linked);
  assert.equal((await service.download(7, 10, "1")).xml, noteXml(1));
});

test("a timed-out emission preserves the signed DPS, blocks duplicate issue and resends identical bytes", async () => {
  const { db, docs } = fixture();
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const sent = [];
  const service = createService(db, {
    configuration: async () => ({
      cnpj: issuer, municipality: "3550308", series: "21", serviceCode: "140101",
      regime: "MEI", environment: 2, key: privateKey,
    }),
    transmit: async (_config, xml) => {
      sent.push(xml);
      if (sent.length === 1) throw Error("simulated timeout");
      return { status: 201, data: { chaveAcesso: key } };
    },
    request: async () => ({ status: 404 }),
    decodeNote: () => noteXml(2),
  });
  const input = { competence: "2026-01-01", description: "Reparo & testes", confirmService: true };
  await assert.rejects(service.emit(7, 10, input), { status: 502 });
  assert.equal(docs.get(2).status, "PENDING");
  assert.equal(docs.get(2).dpsId, dpsId);
  await assert.rejects(service.download(7, 10, "2"), { status: 404 });
  await assert.rejects(service.emit(7, 10, input), { status: 409 });
  await assert.rejects(service.emit(7, 10, { retryPending: true }), { status: 409 });
  docs.get(2).updatedAt = new Date(Date.now() - 61000);
  const authorized = await service.emit(7, 10, { retryPending: true });
  assert.equal(authorized.status, "AUTHORIZED");
  assert.equal(authorized.environment, 2);
  assert.equal(sent.length, 2);
  assert.equal(sent[0], sent[1]);
  assert.equal((await service.link(7, 10, noteXml(1))).status, "LINKED");
});
