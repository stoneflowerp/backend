const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const pdfkit = require("pdfkit");
const service = require("./service");
const { handler, recordPayment } = require("./invoiceController");
exports.generateInvoice = handler(async (req, res) =>
  res.status(201).json({
    message: "Fatura gerada com sucesso",
    invoice: await service.create(
      req.user.tenantId,
      { ...req.body, orderServiceId: req.params.orderId },
      { fromOrder: true },
    ),
  }),
);
exports.getAllInvoices=(req,res)=>require('./pagedInvoices')(req,res);
exports.getInvoiceByOrder = handler(async (req, res) => {
  const invoice = (await service.list(req.user.tenantId)).find(
    (i) =>
      i.orderServiceId === require("./domain").id(req.params.orderId) &&
      i.status !== "cancelada",
  );
  if (!invoice) return res.status(404).json({ error: "Fatura não encontrada" });
  res.json(invoice);
});
exports.registerPayment = recordPayment;
exports.generatePdfInvoice = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { invoiceId } = req.params;

    if (!tenantId) {
      return res.status(400).json({ error: "TenantId não encontrado" });
    }

    const invoice = await prisma.invoice.findFirst({
      where: { id: Number(invoiceId), tenantId, orderService: { tenantId } },
      include: {
        orderService: {
          include: {
            client: true,
            serviceItems: {
              include: { service: true },
            },
            expenses: true,
          },
        },
      },
    });

    if (
      !invoice ||
      !invoice.orderService ||
      invoice.orderService.length === 0
    ) {
      return res.status(404).json({ error: "Fatura não encontrada" });
    }

    const os = invoice.orderService;

    const doc = new pdfkit({ margin: 40 });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="fatura_${invoice.id}.pdf"`,
    );
    doc.on("error", () => {
      if (!res.headersSent)
        res.status(500).json({ error: "Erro ao gerar PDF" });
      else res.end();
    });
    doc.pipe(res);

    const subtotal = invoice.subtotal ?? 0;
    const partsTotal = invoice.partsTotal ?? 0;
    const expensesTotal = invoice.expensesTotal ?? 0;
    const taxRate = invoice.taxRate ?? 0;
    const taxAmount = invoice.taxAmount ?? 0;
    const discount = invoice.discount ?? 0;
    const total = invoice.total ?? 0;
    const bruto = subtotal + partsTotal + expensesTotal;

    // CABEÇALHO
    doc
      .fontSize(18)
      .text("FATURA DE SERVIÇOS — SEM VALOR FISCAL", { align: "center" })
      .moveDown(0.5);

    doc
      .fontSize(10)
      .text(`Número: ${invoice.invoiceNumber || "-"}`, { align: "right" })
      .text(`Data: ${new Date().toLocaleDateString("pt-BR")}`, {
        align: "right",
      })
      .moveDown(1);

    // DADOS DA OS / CLIENTE
    const client = os.client;

    doc
      .fontSize(12)
      .text(`OS Interna: ${os.number}`, { continued: true })
      .text(`   |   OS Física: ${os.physicalNumber || "-"}`)
      .moveDown(0.3);

    doc.text(`Cliente: ${client.name}`);
    if (client.documento) doc.text(`Documento: ${client.documento}`);
    if (client.email) doc.text(`E-mail: ${client.email}`);
    if (client.phone) doc.text(`Telefone: ${client.phone}`);
    doc.moveDown(1);

    // LINHA SEPARADORA
    doc
      .moveTo(40, doc.y)
      .lineTo(570, doc.y)
      .strokeColor("#cccccc")
      .stroke()
      .moveDown(0.5);

    doc
      .fontSize(10)
      .text(
        "Valores registrados na fatura. Consulte a ordem de serviço para o detalhamento operacional.",
      )
      .moveDown();

    // RESUMO FINANCEIRO
    doc
      .moveTo(40, doc.y)
      .lineTo(570, doc.y)
      .strokeColor("#cccccc")
      .stroke()
      .moveDown(0.5);

    doc
      .fontSize(13)
      .text("Resumo Financeiro", { underline: true })
      .moveDown(0.5);

    doc.fontSize(11).text(`Subtotal Serviços: R$ ${subtotal.toFixed(2)}`);
    if (partsTotal > 0) doc.text(`Total Peças: R$ ${partsTotal.toFixed(2)}`);
    doc.text(`Total Despesas:   R$ ${expensesTotal.toFixed(2)}`);
    doc.text(`Subtotal Bruto:   R$ ${bruto.toFixed(2)}`);
    doc.text(`Imposto (${taxRate}%): R$ ${taxAmount.toFixed(2)}`);
    if (discount > 0) doc.text(`Desconto:         R$ ${discount.toFixed(2)}`);

    doc
      .moveDown(0.5)
      .fontSize(13)
      .text(`TOTAL A PAGAR: R$ ${total.toFixed(2)}`, { align: "right" })
      .moveDown(1);

    // RODAPÉ
    doc
      .fontSize(9)
      .fillColor("#666666")
      .text(
        "Este documento é uma cobrança comercial e não substitui documento fiscal. " +
          "Em caso de dúvidas, entre em contato com nosso setor financeiro.",
        { align: "center" },
      );

    doc.end();
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.status(500).json({ error: "Erro ao gerar PDF" });
    else res.end();
  }
};
