const service = require("./profileService");
const { handler } = require("../finances/invoiceController");
const { signSession } = require("./session");
exports.updateMe = handler(async (req, res) => {
  if (!process.env.JWT_SECRET)
    return res.status(503).json({ error: "Autenticação indisponível" });
  const result = await service.update(req.user, req.body);
  const token = signSession(result.credentials, req.tenant);
  res.json({
    user: result.user,
    token,
    passwordChanged: result.passwordChanged,
    message: "Perfil atualizado",
  });
});
