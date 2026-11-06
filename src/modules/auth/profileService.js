const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcrypt");
const { fail, id } = require("../finances/domain");
const db = new PrismaClient();
const publicFields = {
  id: true,
  name: true,
  email: true,
  role: true,
  tenantId: true,
};
const emailValue = (value) => {
  if (
    typeof value !== "string" ||
    value.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
  )
    fail("Informe um e-mail válido");
  return value.trim().toLowerCase();
};
function createProfileService(prisma = db, hasher = bcrypt) {
  async function get(actor) {
    const user = await prisma.user.findFirst({
      where: { id: id(actor.id), tenantId: id(actor.tenantId) },
      select: publicFields,
    });
    if (!user) fail("Usuário não encontrado", 404);
    return user;
  }
  async function update(actor, input) {
    if (!input || typeof input !== "object" || Array.isArray(input))
      fail("Dados inválidos");
    const allowed = [
      "name",
      "email",
      "currentPassword",
      "newPassword",
      "confirmPassword",
    ];
    if (Object.keys(input).some((key) => !allowed.includes(key)))
      fail("Apenas nome, e-mail e senha podem ser alterados no perfil");
    if (
      input.name !== undefined &&
      (typeof input.name !== "string" ||
        !input.name.trim() ||
        input.name.trim().length > 120)
    )
      fail("Informe um nome de até 120 caracteres");
    const email =
      input.email === undefined ? undefined : emailValue(input.email);
    const changingPassword =
      input.newPassword !== undefined && input.newPassword !== "";
    if (changingPassword) {
      if (
        typeof input.newPassword !== "string" ||
        input.newPassword.length < 8 ||
        Buffer.byteLength(input.newPassword, "utf8") > 72
      )
        fail(
          "A nova senha deve ter pelo menos 8 caracteres e não pode ser muito longa",
        );
      if (input.newPassword !== input.confirmPassword)
        fail("A confirmação da nova senha não confere");
    } else if (input.confirmPassword) fail("Informe a nova senha");
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id=${id(actor.id)} AND "tenantId"=${id(actor.tenantId)} FOR UPDATE`;
      const current = await tx.user.findFirst({
        where: { id: id(actor.id), tenantId: id(actor.tenantId) },
      });
      if (!current) fail("Usuário não encontrado", 404);
      const changingEmail = email !== undefined && email !== current.email;
      if (changingPassword || changingEmail) {
        if (
          typeof input.currentPassword !== "string" ||
          !(await hasher.compare(input.currentPassword, current.password))
        )
          fail("Senha atual incorreta");
      }
      if (
        changingEmail &&
        (await tx.user.findFirst({
          where: {
            tenantId: current.tenantId,
            email: { equals: email, mode: "insensitive" },
            NOT: { id: current.id },
          },
          select: { id: true },
        }))
      )
        fail("Este e-mail já está em uso nesta empresa", 409);
      const data = {};
      if (input.name !== undefined) data.name = input.name.trim();
      if (email !== undefined) data.email = email;
      if (changingPassword)
        data.password = await hasher.hash(input.newPassword, 12);
      const updated = Object.keys(data).length
        ? await tx.user.update({ where: { id: current.id }, data })
        : current;
      const user = Object.fromEntries(
        Object.keys(publicFields).map((key) => [key, updated[key]]),
      );
      return { user, passwordChanged: changingPassword, credentials: updated };
    });
  }
  return { get, update };
}
module.exports = {
  ...createProfileService(),
  createProfileService,
  emailValue,
};
