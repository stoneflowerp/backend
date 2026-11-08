const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { X509Certificate, createPrivateKey } = require("node:crypto");
const { Agent } = require("node:https");
const { gzipSync, gunzipSync } = require("node:zlib");
const axios = require("axios");
const { fail } = require("../finances/domain");

const endpoints = {
  1: "https://sefin.nfse.gov.br/SefinNacional",
  2: "https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional",
};

async function configuration(tenantId, issuer) {
  if (!process.env.NFSE_CONFIG_DIR) return null;
  const folder = path.join(process.env.NFSE_CONFIG_DIR, String(tenantId));
  let raw;
  try {
    raw = await readFile(path.join(folder, "config.json"), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    fail("Não foi possível ler a configuração fiscal da empresa.", 503);
  }
  try {
    const config = JSON.parse(raw);
    if (!config || config.cnpj !== issuer || !/^\d{14}$/.test(issuer) ||
        ![1, 2].includes(config.environment) ||
        typeof config.municipality !== "string" || !/^\d{7}$/.test(config.municipality) ||
        typeof config.series !== "string" || !/^\d{1,5}$/.test(config.series) || Number(config.series) === 0 ||
        typeof config.serviceCode !== "string" || !/^\d{6}$/.test(config.serviceCode) ||
        !["MEI", "SIMPLES"].includes(config.regime) ||
        config.scenario !== "LOCAL_SERVICE_NO_WITHHOLDING" ||
        (config.municipalCode != null && !/^\d{3}$/.test(config.municipalCode)) ||
        (config.nbs != null && !/^\d{9}$/.test(config.nbs)) ||
        (config.municipalRegistration != null && !/^[\w./-]{1,15}$/.test(config.municipalRegistration)) ||
        (config.regime === "SIMPLES" && (!/^\d{1,2}\.\d{2}$/.test(config.estimatedSimplesRate) || Number(config.estimatedSimplesRate) <= 0)))
      throw Error("Parâmetros inválidos");
    if (config.environment === 1 && process.env.NFSE_ENABLE_PRODUCTION !== "true")
      fail("A emissão fiscal em produção está desabilitada neste servidor.", 503);
    const [cert, key] = await Promise.all([
      readFile(path.join(folder, "cert.pem"), "utf8"),
      readFile(path.join(folder, "key.pem"), "utf8"),
    ]);
    const certificate = new X509Certificate(cert);
    const commonName = certificate.subject.split("\n").find(line => line.startsWith("CN="));
    if (!commonName?.endsWith(":" + issuer) ||
        !certificate.checkPrivateKey(createPrivateKey(key)) ||
        Date.parse(certificate.validFrom) > Date.now() || Date.parse(certificate.validTo) <= Date.now())
      throw Error("Certificado incompatível");
    return { ...config, cert, key, leafCertificate: certificate.toString() };
  } catch (error) {
    if (error.status) throw error;
    fail("Revise os parâmetros fiscais e o certificado da empresa no servidor.", 503);
  }
}

async function request(config, method, route, data) {
  const agent = new Agent({ cert: config.cert, key: config.key });
  try {
    return await axios.request({
      method, url: endpoints[config.environment] + route, data,
      httpsAgent: agent, timeout: 15000, maxRedirects: 0,
      proxy: false, maxContentLength: 250000, validateStatus: () => true,
    });
  } finally {
    agent.destroy();
  }
}

function transmit(config, xml) {
  return request(config, "POST", "/nfse", {
    dpsXmlGZipB64: gzipSync(Buffer.from(xml)).toString("base64"),
  });
}

function decodeNote(response) {
  const packed = response.data?.nfseXmlGZipB64;
  if (typeof packed !== "string" || packed.length > 200000)
    fail("O Emissor Nacional não devolveu o XML esperado.", 502);
  return gunzipSync(Buffer.from(packed, "base64"), { maxOutputLength: 70000 }).toString("utf8");
}

module.exports = { configuration, request, transmit, decodeNote };
