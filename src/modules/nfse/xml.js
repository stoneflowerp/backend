const { DOMParser } = require("@xmldom/xmldom");
const { SignedXml } = require("xml-crypto");
const { cents, fail } = require("../finances/domain");

const namespace = "http://www.sped.fazenda.gov.br/nfse";
const canonical = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315";
const signatureNamespace = "http://www.w3.org/2000/09/xmldsig#";
const digits = value => String(value ?? "").replace(/\D/g, "");
const escape = value => String(value).replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]);
const tag = (name, value) => `<${name}>${escape(value)}</${name}>`;
const child = (node, name) => Array.from(node?.childNodes ?? [])
  .find(item => item.localName === name && item.namespaceURI === namespace);
const value = (node, name) => child(node, name)?.textContent;

function readNote(xml) {
  if (typeof xml !== "string" || Buffer.byteLength(xml) > 70000 || /<!\s*(DOCTYPE|ENTITY)/i.test(xml))
    fail("Envie um XML de NFS-e nacional de até 70 KB.");
  let root;
  try {
    root = new DOMParser({ onError: () => { throw Error("XML inválido"); } })
      .parseFromString(xml, "application/xml").documentElement;
  } catch {
    fail("XML inválido.");
  }
  const info = child(root, "infNFSe");
  const dps = child(child(info, "DPS"), "infDPS");
  const key = info?.getAttribute("Id")?.match(/^NFS(\d{50})$/)?.[1];
  const number = value(info, "nNFSe");
  const environment = Number(value(dps, "tpAmb"));
  const issuer = value(child(info, "emit"), "CNPJ");
  const receiver = child(dps, "toma");
  const dpsId = dps?.getAttribute("Id");
  if (root?.localName !== "NFSe" || root.namespaceURI !== namespace || !key ||
      !/^\d{1,13}$/.test(number ?? "") || ![1, 2].includes(environment) ||
      !/^\d{14}$/.test(issuer ?? "") || !/^DPS\d{42}$/.test(dpsId ?? "") ||
      value(child(dps, "prest"), "CNPJ") !== issuer ||
      dpsId.slice(10, 25) !== "2" + issuer || key.slice(8, 23) !== "2" + issuer ||
      !["100", "102", "103", "107"].includes(value(info, "cStat")))
    fail("O arquivo precisa ser uma NFS-e do padrão nacional.");
  return {
    accessKey: key, number, environment, issuer, dpsId,
    customer: value(receiver, "CNPJ") || value(receiver, "CPF"),
  };
}

function buildDps(invoice, config, sequence, input, now = new Date()) {
  const issuer = digits(invoice.tenant.companyDocument);
  const customer = digits(invoice.orderService.client.documento);
  const name = String(invoice.orderService.client.razaoSocial || invoice.orderService.client.name).trim();
  const competence = input.competence;
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: invoice.tenant.timezone || "America/Sao_Paulo" }).format(now);
  const parsed = new Date(competence);
  const description = typeof input.description === "string" ? input.description.trim() : "";
  if (!/^\d{14}$/.test(issuer) || !/^(\d{11}|\d{14})$/.test(customer) || !name || name.length > 150)
    fail("Informe o CNPJ da empresa e confira o nome e o CPF ou CNPJ do cliente.");
  if (typeof competence !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(competence) ||
      !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== competence || competence > today)
    fail("Informe uma data de competência válida.");
  if (!description || description.length > 2000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(description))
    fail("Informe a descrição fiscal do serviço, com até 2.000 caracteres.");
  const amount = cents(invoice.total);
  if (input.confirmService !== true || amount <= 0 ||
      [invoice.expensesTotal, invoice.taxAmount, invoice.discount].some(item => cents(item) !== 0) ||
      cents(invoice.subtotal) !== amount)
    fail("A emissão direta aceita somente faturas integralmente de serviços, sem despesas, descontos ou imposto comercial.");
  const { municipality, series, serviceCode, municipalCode, nbs, municipalRegistration, regime, estimatedSimplesRate } = config;
  const id = `DPS${municipality}2${issuer}${series.padStart(5, "0")}${String(sequence).padStart(15, "0")}`;
  const optional = (key, data) => data ? tag(key, data) : "";
  const date = now.toISOString().slice(0, 19) + "+00:00";
  const totalTax = regime === "MEI" ? tag("indTotTrib", "0") : tag("pTotTribSN", estimatedSimplesRate);
  const xml = `<DPS xmlns="${namespace}" versao="1.01"><infDPS Id="${id}">`
    + tag("tpAmb", config.environment) + tag("dhEmi", date) + tag("verAplic", "StoneFlow-1")
    + tag("serie", series) + tag("nDPS", sequence) + tag("dCompet", competence) + tag("tpEmit", "1") + tag("cLocEmi", municipality)
    + "<prest>" + tag("CNPJ", issuer) + optional("IM", municipalRegistration)
    + "<regTrib>" + tag("opSimpNac", regime === "MEI" ? "2" : "3")
    + (regime === "SIMPLES" ? tag("regApTribSN", "1") : "") + tag("regEspTrib", "0") + "</regTrib></prest>"
    + "<toma>" + tag(customer.length === 14 ? "CNPJ" : "CPF", customer) + tag("xNome", name) + "</toma>"
    + "<serv><locPrest>" + tag("cLocPrestacao", municipality) + "</locPrest><cServ>"
    + tag("cTribNac", serviceCode) + optional("cTribMun", municipalCode)
    + tag("xDescServ", description) + optional("cNBS", nbs) + "</cServ></serv>"
    + "<valores><vServPrest>" + tag("vServ", (amount / 100).toFixed(2)) + "</vServPrest>"
    + "<trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>1</tpRetISSQN></tribMun>"
    + "<totTrib>" + totalTax + "</totTrib></trib></valores></infDPS></DPS>";
  return { id, xml };
}

function signDps(xml, config) {
  const signer = new SignedXml({
    privateKey: config.key,
    publicCert: config.leafCertificate,
    canonicalizationAlgorithm: canonical,
    signatureAlgorithm: signatureNamespace + "rsa-sha1",
  });
  signer.addReference({
    xpath: "/*[local-name()='DPS']/*[local-name()='infDPS']",
    transforms: [signatureNamespace + "enveloped-signature", canonical],
    digestAlgorithm: signatureNamespace + "sha1",
  });
  signer.computeSignature(xml);
  return '<?xml version="1.0" encoding="UTF-8"?>' + signer.getSignedXml();
}

module.exports = { digits, readNote, buildDps, signDps };
