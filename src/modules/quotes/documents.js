const PDFDocument = require("pdfkit");
const nodemailer = require("nodemailer");
const money = cents => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const date = value => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(new Date(value));
function pdf(quote, logo) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 44, size: "A4" });
    const buffers = [];
    doc.on("data", buffer => buffers.push(buffer));
    doc.on("end", () => resolve(Buffer.concat(buffers)));
    doc.on("error", reject);
    if (logo) {
      try { doc.image(Buffer.from(logo.split(",")[1], "base64"), { fit: [120, 48] }).moveDown(); }
      catch { /* Invalid image data does not prevent downloading the estimate. */ }
    }
    doc.fontSize(11).text(quote.company?.companyName ?? "").text([
      quote.company?.companyDocument, quote.company?.companyPhone, quote.company?.companyEmail,
    ].filter(Boolean).join("  |  "));
    doc.moveDown().fontSize(19).text(`Orçamento ${quote.numberLabel} · revisão ${quote.revision}`);
    doc.fontSize(10).text(`Emissão: ${date(quote.issuedAt)}  |  Válido até: ${date(new Date(+quote.validUntil - 1))}`);
    doc.text(`Cliente: ${quote.client?.name ?? "—"}`);
    doc.text(`Aparelho: ${[quote.equipment?.brand, quote.equipment?.model].filter(Boolean).join(" ") || quote.equipment?.name || "—"}`);
    doc.text(`Série/IMEI: ${quote.serial || "—"}`);
    if (quote.accessories) doc.text("Acessórios: " + quote.accessories);
    if (quote.condition) doc.text("Estado físico: " + quote.condition);
    doc.moveDown().text("Defeito relatado: " + quote.reportedIssue).text("Diagnóstico: " + quote.diagnosis);
    doc.moveDown().font("Helvetica-Bold").text("Itens").font("Helvetica");
    for (const item of quote.items) {
      const type = item.type === "PART" ? "Peça" : "Serviço";
      const decision = item.accepted === false ? " · recusado" : item.optional ? " · opcional" : "";
      doc.moveDown(0.35).text(`${type} · ${item.description}${decision}`);
      doc.text(`${item.quantity} × ${money(item.unitCents)} · desconto ${money(item.discountCents)} · total ${money(item.totalCents)}`, { indent: 12 });
    }
    const subtotal = quote.items.filter(item => item.accepted !== false).reduce((sum, item) => sum + item.totalCents, 0);
    doc.moveDown().text("Subtotal: " + money(subtotal)).text("Desconto geral: " + money(quote.discountCents))
      .text("Acréscimos: " + money(quote.surchargeCents))
      .font("Helvetica-Bold").text("Total: " + money(quote.approvedCents ?? quote.totalCents)).font("Helvetica");
    doc.moveDown().text(`Prazo estimado: ${quote.executionDays} dia(s) · Garantia: ${quote.warrantyDays} dia(s)`);
    if (quote.diagnosticCents > 0) doc.text("Taxa de diagnóstico em caso de reprovação: " + money(quote.diagnosticCents));
    if (quote.customerNotes) doc.moveDown().text(quote.customerNotes);
    if (quote.terms) doc.moveDown().text("Termos e condições").text(quote.terms);
    doc.end();
  });
}
async function sendEmail({ to, subject, text, attachment }) {
  if (!process.env.QUOTE_SMTP_URL || !process.env.QUOTE_EMAIL_FROM) {
    const error = new Error("Configure o envio de orçamentos por e-mail");
    error.status = 503;
    throw error;
  }
  const transport = nodemailer.createTransport(process.env.QUOTE_SMTP_URL, {
    disableFileAccess: true, disableUrlAccess: true, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 30000,
  });
  await transport.sendMail({ from: process.env.QUOTE_EMAIL_FROM, to, subject, text, attachments: attachment ? [attachment] : [] });
}
module.exports = { pdf, sendEmail, money };
