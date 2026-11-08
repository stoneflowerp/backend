const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const puppeteer = require("puppeteer");

exports.emitirOS = async (req, res) => {
  const id = Number(req.params.id);

  let browser;
  try {
    const order = await prisma.orderService.findFirst({
      where: { id, tenantId: req.user.tenantId },
      include: {
        client: true,
        technician: true,
        serviceItems: { include: { service: true } },
        expenses: true,
        equipmentList: { include: { equipment: true } },
      },
    });

    if (!order) {
      return res.status(404).json({ error: "Ordem não encontrada" });
    }

    const escape = (value) =>
      String(value ?? "").replace(
        /[&<>"']/g,
        (c) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
          })[c],
      );
    const html = `
      <html>
      <head>
        <style>
          body { font-family: Arial; padding: 30px; }
          h1 { text-align: center; }
          .section { margin-top: 20px; }
          table { width: 100%; border-collapse: collapse; margin-top: 10px; }
          th, td { border: 1px solid #ddd; padding: 8px; }
          th { background: #f5f5f5; }
        </style>
      </head>
      <body>

        <h1>ORDEM DE SERVIÇO</h1>

        <div class="section">
          <strong>Número:</strong> ${escape(order.number)} <br/>
          <strong>Cliente:</strong> ${escape(order.client?.name || "-")} <br/>
          <strong>Status:</strong> ${order.status} <br/>
          <strong>Data:</strong> ${new Date(order.createdAt).toLocaleDateString()}
        </div>

        <div class="section">
          <strong>Descrição:</strong>
          <p>${escape(order.description || "-")}</p>
        </div>

        <div class="section">
          <strong>Serviços</strong>
          <table>
            <tr>
              <th>Serviço</th>
              <th>Qtd</th>
              <th>Valor</th>
              <th>Total</th>
            </tr>
            ${order.serviceItems
              .map(
                (item) => `
              <tr>
                <td>${escape(item.service?.name)}</td>
                <td>${item.quantity}</td>
                <td>R$ ${item.unitPrice}</td>
                <td>R$ ${item.totalPrice}</td>
              </tr>
            `,
              )
              .join("")}
          </table>
        </div>

        <div class="section">
          <strong>Despesas</strong>
          <table>
            <tr>
              <th>Descrição</th>
              <th>Valor</th>
            </tr>
            ${order.expenses
              .map(
                (exp) => `
              <tr>
                <td>${escape(exp.description)}</td>
                <td>R$ ${exp.amount}</td>
              </tr>
            `,
              )
              .join("")}
          </table>
        </div>

        <div class="section">
          <h3>Total: R$ ${order.billingValue || 0}</h3>
        </div>

      </body>
      </html>
    `;

    // =========================
    // Gerar PDF
    // =========================
    browser = await puppeteer.launch({
      executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || (require("fs").existsSync(
        "C:\Program Files\Google\Chrome\Application\chrome.exe",
      )
        ? "C:\Program Files\Google\Chrome\Application\chrome.exe"
        : undefined),
      args: process.env.PUPPETEER_DISABLE_SANDBOX === "1" ? ["--no-sandbox"] : [],
    });
    const page = await browser.newPage();

    await page.setContent(html, { waitUntil: "networkidle0" });

    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true,
    });

    await browser.close();
    browser = null;

    // =========================
    // Retornar PDF
    // =========================
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename=ordem-${escape(order.number)}.pdf`,
    });

    res.send(Buffer.from(pdfBuffer));
  } catch (err) {
    console.error(err);
    res.status(500).json({
      error: "Erro ao gerar PDF",
      detail: err.message,
    });
  } finally {
    if (browser) await browser.close();
  }
};

exports.getAllOrders = require("../lists").resource("orders");

exports.getOrdersTypes = require("../lists").resource("orderTypes");

exports.getOrderById = require("../finances/invoiceController").handler(
  async (req, res) => {
    res.json(await require("./service").get(req.user.tenantId, req.params.id));
  },
);

exports.createOrder = require("../finances/invoiceController").handler(
  async (req, res) => {
    res.status(201).json(await require("./service").create(req.user, req.body));
  },
);

exports.updateOrder = require("../finances/invoiceController").handler(
  async (req, res) => {
    res.json(
      await require("./service").update(req.user, req.params.id, req.body),
    );
  },
);

exports.deleteOrder = require("../finances/invoiceController").handler(
  async (req, res) => {
    require("../finances/domain").fail(
      "Ordens possuem histórico de auditoria. Use o cancelamento em vez de excluir.",
      409,
    );
  },
);

// GET /orders/summary
exports.getOrdersSummary = require("../finances/invoiceController").handler(
  async (req, res) => {
    const rows = await prisma.orderService.groupBy({
      by: ["status"],
      where: { tenantId: req.user.tenantId },
      _count: { id: true },
    });
    const count = (s) => rows.find((r) => r.status === s)?._count.id || 0;
    res.json({
      total: rows.reduce((s, r) => s + r._count.id, 0),
      open: count("OPEN"),
      inProgress: count("IN_PROGRESS"),
      finished: count("FINISHED"),
      pending: count("PENDING"),
      canceled: count("CANCELED"),
    });
  },
);

// POST /order-types
exports.createOrderType = async (req, res) => {
  // controle de permissão (ajuste os perfis que podem criar)
  if (!["ADMIN"].includes(req.user.role)) {
    return res.status(403).send("Acesso negado");
  }

  const tenantId = req.user?.tenantId;

  if (!tenantId) {
    return res.status(400).json({ error: "TenantId não encontrado" });
  }

  const { name, description, checklistTemplate } = req.body;

  try {
    // validações básicas
    if (!name || !name.trim()) {
      return res
        .status(400)
        .json({ error: "Nome do tipo de checklist é obrigatório." });
    }

    if (!Array.isArray(checklistTemplate) || checklistTemplate.length === 0) {
      return res.status(400).json({
        error: "Checklist template é obrigatório e deve ter ao menos um campo.",
      });
    }

    // validação dos itens do checklist
    const invalidItem = checklistTemplate.find(
      (item) =>
        !item.id ||
        !item.tipo ||
        !item.label ||
        !["text", "boolean", "number", "photo", "signature"].includes(
          item.tipo,
        ),
    );

    if (invalidItem) {
      return res.status(400).json({
        error:
          "Checklist possui itens inválidos. Verifique id, tipo e label de cada campo.",
      });
    }

    const orderType = await prisma.orderType.create({
      data: {
        tenantId,
        name,
        description: description || null,
        checklistTemplate, // campo Json no Prisma
      },
    });

    return res.status(201).json(orderType);
  } catch (err) {
    console.error(err);
    return res.status(400).json({
      error: "Erro ao criar tipo de OS.",
      detail: err?.message || err,
    });
  }
};

// GET /order-types
exports.getOrderTypes = require("../lists").resource("orderTypes");

// GET /order-types/:id
exports.getOrderTypeById = require("../finances/invoiceController").handler(
  async (req, res) => {
    const row = await prisma.orderType.findFirst({
      where: {
        id: require("../finances/domain").id(req.params.id),
        tenantId: req.user.tenantId,
      },
    });
    if (!row) return res.status(404).json({ error: "Tipo não encontrado" });
    res.json(row);
  },
);

// PUT /order-types/:id
exports.updateOrderType = require("../finances/invoiceController").handler(
  async (req, res) => {
    if (!["ADMIN", "TENANT_ADMIN"].includes(req.user.role))
      return res.status(403).json({ error: "Acesso negado" });
    const data = {};
    for (const field of ["name", "description", "checklistTemplate"])
      if (req.body[field] !== undefined) data[field] = req.body[field];
    if (data.checklistTemplate && !Array.isArray(data.checklistTemplate))
      require("../finances/domain").fail("Checklist inválido");
    const result = await prisma.orderType.updateMany({
      where: {
        id: require("../finances/domain").id(req.params.id),
        tenantId: req.user.tenantId,
      },
      data,
    });
    if (!result.count)
      return res.status(404).json({ error: "Tipo não encontrado" });
    res.json({ updated: true });
  },
);

// DELETE /order-types/:id
exports.deleteOrderType = require("../finances/invoiceController").handler(
  async (req, res) => {
    require("../finances/domain").fail(
      "Tipos utilizados preservam o histórico e não podem ser excluídos",
      409,
    );
  },
);

// POST /orders/finishOrder/:id
exports.finishOrder = require("../finances/invoiceController").handler(
  async (req, res) => {
    res.json(
      await require("./service").update(req.user, req.params.id, {
        ...req.body,
        status: "FINISHED",
      }),
    );
  },
);

// POST /orders/:id/checkin
exports.checkInOrder = require("../finances/invoiceController").handler(
  async (req, res) => {
    res.json(
      await require("./service").update(req.user, req.params.id, {
        location: req.body.location,
        status: "IN_PROGRESS",
      }),
    );
  },
);

// Função auxiliar para gerar número interno da OS
