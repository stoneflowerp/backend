const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();


// GET /settings/os-numbering
exports.getOsNumberingSettings = async (req, res) => {
  try {
    const keys = ['OS_PHYSICAL_AUTO', 'OS_PHYSICAL_NEXT'];

    const rows = await prisma.systemSetting.findMany({
      where: { key: { in: keys } },
    });

    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));

    return res.json({
      auto: map.OS_PHYSICAL_AUTO === 'true',
      next: map.OS_PHYSICAL_NEXT ? Number(map.OS_PHYSICAL_NEXT) : null,
    });
  } catch (e) {
    console.error(e);
    return res.status(400).json({ error: 'Erro ao buscar configurações.' });
  }
};

// PUT /settings/os-numbering
exports.updateOsNumberingSettings = async (req, res) => {
  try {
    const { auto, next } = req.body; // auto: boolean, next: number | null

    await prisma.$transaction(async (tx) => {
      await tx.systemSetting.upsert({
        where: { key: 'OS_PHYSICAL_AUTO' },
        update: { value: String(!!auto) },
        create: { key: 'OS_PHYSICAL_AUTO', value: String(!!auto) },
      });

      if (next !== undefined && next !== null) {
        await tx.systemSetting.upsert({
          where: { key: 'OS_PHYSICAL_NEXT' },
          update: { value: String(next) },
          create: { key: 'OS_PHYSICAL_NEXT', value: String(next) },
        });
      }
    });

    return res.json({ ok: true });
  } catch (e) {
    console.error(e);
    return res
      .status(400)
      .json({ error: 'Erro ao salvar configurações de numeração.' });
  }
};
