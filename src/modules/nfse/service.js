const { prisma } = require("../../utils/prisma");
const { id, fail } = require("../finances/domain");
const { scope } = require("../finances/service");
const national = require("./national");
const { digits, readNote, buildDps, signDps } = require("./xml");

const select = { environment: true, status: true, accessKey: true, number: true, dpsId: true };
const portal = "https://www.nfse.gov.br/EmissorNacional";

function createService(db = prisma, api = national) {
  async function invoice(tenantId, invoiceId, tx = db) {
    const row = await tx.invoice.findFirst({
      where: { id: id(invoiceId), ...scope(tenantId) },
      include: {
        tenant: { select: { companyName: true, companyDocument: true, timezone: true } },
        orderService: { include: { client: { select: { name: true, documento: true, razaoSocial: true } } } },
        nfseDocuments: { select, orderBy: { environment: "asc" } },
      },
    });
    if (!row) fail("Fatura não encontrada.", 404);
    return row;
  }

  async function locked(tx, tenantId, invoiceId) {
    await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${id(invoiceId)} AND "tenantId" = ${id(tenantId)} FOR UPDATE`;
    const row = await invoice(tenantId, invoiceId, tx);
    if (["rascunho", "cancelada"].includes(row.status))
      fail("A fatura deve estar emitida e ativa.", 409);
    return row;
  }

  async function info(tenantId, invoiceId) {
    const row = await invoice(tenantId, invoiceId);
    const issuer = digits(row.tenant.companyDocument);
    let configuration;
    let configurationError;
    try {
      configuration = await api.configuration(id(tenantId), issuer);
    } catch (error) {
      if (!error.status) throw error;
      configurationError = error.message;
    }
    return {
      portal, issuer, company: row.tenant.companyName,
      customer: row.orderService.client.razaoSocial || row.orderService.client.name,
      customerDocument: row.orderService.client.documento,
      description: row.orderService.report || row.orderService.description,
      total: row.total, documents: row.nfseDocuments, configurationError,
      environment: configuration?.environment ?? null,
      serviceCode: configuration?.serviceCode ?? null,
      municipality: configuration?.municipality ?? null,
    };
  }

  async function link(tenantId, invoiceId, xml) {
    const note = readNote(xml);
    return db.$transaction(async tx => {
      const row = await locked(tx, tenantId, invoiceId);
      if (note.environment !== 1 || note.issuer !== digits(row.tenant.companyDocument) ||
          !note.customer || note.customer !== digits(row.orderService.client.documento))
        fail("O XML deve ser de produção e identificar o CNPJ da empresa e o CPF/CNPJ do cliente desta fatura.");
      const existing = row.nfseDocuments.find(doc => doc.environment === 1);
      if (existing?.accessKey === note.accessKey) return existing;
      if (existing && existing.status !== "REJECTED")
        fail("A fatura já tem uma NFS-e ou uma transmissão pendente em produção.", 409);
      const data = {
        environment: 1, status: "LINKED", accessKey: note.accessKey,
        number: note.number, dpsId: note.dpsId, xml,
      };
      return tx.nfseDocument.upsert({
        where: { invoiceId_environment: { invoiceId: row.id, environment: 1 } },
        create: { ...data, invoiceId: row.id }, update: data, select,
      });
    });
  }

  async function saveAuthorized(row, pending, response) {
    const xml = api.decodeNote(response);
    const note = readNote(xml);
    if (note.environment !== pending.environment || note.dpsId !== pending.dpsId ||
        note.issuer !== digits(row.tenant.companyDocument) || response.data.chaveAcesso !== note.accessKey)
      fail("A resposta fiscal não corresponde à DPS transmitida.", 502);
    await db.nfseDocument.updateMany({
      where: { invoiceId: row.id, environment: pending.environment, dpsId: pending.dpsId, status: "PENDING" },
      data: { status: "AUTHORIZED", accessKey: note.accessKey, number: note.number, xml },
    });
    return db.nfseDocument.findUnique({
      where: { invoiceId_environment: { invoiceId: row.id, environment: pending.environment } }, select,
    });
  }

  async function emit(tenantId, invoiceId, input) {
    const initial = await invoice(tenantId, invoiceId);
    const config = await api.configuration(id(tenantId), digits(initial.tenant.companyDocument));
    if (!config) fail("Configure a emissão direta da empresa ou utilize o portal oficial.", 409);
    const { row, pending, signedXml } = await db.$transaction(async tx => {
      const row = await locked(tx, tenantId, invoiceId);
      if (digits(row.tenant.companyDocument) !== config.cnpj)
        fail("O CNPJ da empresa foi alterado. Revise a configuração fiscal.", 409);
      const previous = row.nfseDocuments.find(doc => doc.environment === config.environment);
      if (input?.retryPending === true) {
        if (previous?.status !== "PENDING")
          fail("Não há DPS pendente neste ambiente.", 409);
        const record = await tx.nfseDocument.findUnique({
          where: { invoiceId_environment: { invoiceId: row.id, environment: config.environment } },
          select: { id: true, xml: true, updatedAt: true },
        });
        if (!record?.xml || Date.now() - record.updatedAt.getTime() < 60000)
          fail("Aguarde um minuto após a última tentativa antes de reenviar a mesma DPS.", 409);
        await tx.nfseDocument.update({ where: { id: record.id }, data: { updatedAt: new Date() } });
        return { row, pending: previous, signedXml: record.xml };
      }
      if (previous && previous.status !== "REJECTED")
        fail("Já existe uma NFS-e ou uma transmissão pendente neste ambiente.", 409);
      const record = await tx.nfseDocument.upsert({
        where: { invoiceId_environment: { invoiceId: row.id, environment: config.environment } },
        create: { invoiceId: row.id, environment: config.environment, status: "PENDING" },
        update: { status: "PENDING" },
      });
      const dps = buildDps(row, config, record.id, input ?? {});
      if (previous?.dpsId && previous.dpsId !== dps.id)
        fail("A série ou o município mudou após a tentativa anterior. Concilie a DPS existente.", 409);
      const signedXml = signDps(dps.xml, config);
      const pending = await tx.nfseDocument.update({
        where: { id: record.id }, data: { dpsId: dps.id, xml: signedXml }, select,
      });
      return { row, pending, signedXml };
    });
    let response;
    try {
      if (input?.retryPending === true) {
        const lookup = await api.request(config, "GET", "/dps/" + pending.dpsId);
        if (lookup.status === 200)
          return await recoverAuthorized(row, pending, config, lookup);
        if (lookup.status !== 404) throw Error("Consulta inconclusiva");
      }
      response = await api.transmit(config, signedXml);
      if (response.status >= 200 && response.status < 300)
        return await saveAuthorized(row, pending, response);
    } catch {
      fail("A transmissão ficou pendente. Consulte a DPS antes de uma nova tentativa.", 502);
    }
    const errors = response.data?.erros;
    if (response.status === 400 && Array.isArray(errors) && errors.length) {
      // Reconcile before enabling a retry, including when the authority reports a duplicate DPS.
      let lookup;
      try { lookup = await api.request(config, "GET", "/dps/" + pending.dpsId); } catch {}
      if (lookup?.status === 404) {
        await db.nfseDocument.updateMany({
          where: { invoiceId: row.id, environment: pending.environment, dpsId: pending.dpsId, status: "PENDING" },
          data: { status: "REJECTED" },
        });
        const code = errors.map(item => item?.Codigo ?? item?.codigo)
          .filter(code => typeof code === "string" && /^[A-Z0-9]{1,12}$/.test(code)).join(", ");
        fail("DPS rejeitada pelo Emissor Nacional" + (code ? " (" + code + ")." : "."), 422);
      }
    }
    fail("O Emissor Nacional não confirmou a emissão. Consulte a DPS para conciliar.", 502);
  }

  async function recoverAuthorized(row, pending, config, lookup) {
    const key = lookup.data?.chaveAcesso;
    if (lookup.status !== 200 || !/^\d{50}$/.test(key ?? "")) throw Error("Consulta inconclusiva");
    const response = await api.request(config, "GET", "/nfse/" + key);
    if (response.status !== 200) throw Error("Nota não recuperada");
    return saveAuthorized(row, pending, { data: { ...response.data, chaveAcesso: key } });
  }

  async function reconcile(tenantId, invoiceId, environment) {
    const row = await invoice(tenantId, invoiceId);
    const pending = row.nfseDocuments.find(doc => doc.environment === Number(environment) && doc.status === "PENDING");
    if (!pending) fail("Não há DPS pendente neste ambiente.", 404);
    const config = await api.configuration(id(tenantId), digits(row.tenant.companyDocument));
    if (!config || config.environment !== pending.environment)
      fail("Ative a configuração fiscal do ambiente desta DPS para consultá-la.", 409);
    try {
      const lookup = await api.request(config, "GET", "/dps/" + pending.dpsId);
      if (lookup.status === 404) fail("Ainda não há NFS-e localizada para esta DPS. A tentativa continua pendente.", 409);
      return await recoverAuthorized(row, pending, config, lookup);
    } catch (error) {
      if (error.status === 409) throw error;
      fail("Não foi possível conciliar a DPS no Emissor Nacional.", 502);
    }
  }

  async function download(tenantId, invoiceId, environment) {
    if (!["1", "2"].includes(environment)) fail("Ambiente inválido.");
    const row = await invoice(tenantId, invoiceId);
    const document = await db.nfseDocument.findUnique({
      where: { invoiceId_environment: { invoiceId: row.id, environment: Number(environment) } },
      select: { accessKey: true, xml: true },
    });
    if (!document?.xml || !document.accessKey) fail("XML não encontrado.", 404);
    return document;
  }

  return { info, link, emit, reconcile, download };
}

module.exports = { ...createService(), createService };
