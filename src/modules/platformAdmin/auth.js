const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { createHash } = require("node:crypto");
const { fail } = require("../finances/domain");

const audience = "stoneflow-platform-admin";
const version = hash => createHash("sha256").update(hash).digest("hex");

function configuration(env) {
  const email = env.PLATFORM_ADMIN_EMAIL?.trim().toLowerCase();
  const hash = env.PLATFORM_ADMIN_PASSWORD_HASH;
  const secret = env.PLATFORM_ADMIN_JWT_SECRET;
  if (!email || !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash ?? "") ||
      !secret || secret.length < 32 || secret === env.JWT_SECRET)
    fail("O acesso administrativo ainda não está configurado.", 503);
  return { email, hash, secret };
}

function createAuth(env = process.env, now = Date.now) {
  // Um limite global também funciona atrás de um proxy sem confiar em cabeçalhos de IP.
  let attempts = 0;
  let windowEnds = 0;

  async function login(input) {
    const { email, hash, secret } = configuration(env);
    const time = now();
    if (time >= windowEnds) {
      attempts = 0;
      windowEnds = time + 60000;
    }
    if (attempts >= 12) fail("Muitas tentativas. Aguarde um minuto e tente novamente.", 429);
    attempts++;
    const attemptWindow = windowEnds;
    const password = input?.password;
    if (typeof password !== "string" || !password || Buffer.byteLength(password) > 72 ||
        typeof input.email !== "string")
      fail("E-mail ou senha inválidos.", 401);
    const validPassword = await bcrypt.compare(password, hash);
    if (!validPassword || input.email.trim().toLowerCase() !== email)
      fail("E-mail ou senha inválidos.", 401);
    // Sucessos não ocupam a cota de falhas e não reiniciam o limite.
    if (attemptWindow === windowEnds) attempts--;
    const token = jwt.sign({ authVersion: version(hash) }, secret, {
      audience, subject: email, algorithm: "HS256", expiresIn: "1h",
    });
    return { token, email };
  }

  function authenticate(authorization) {
    const { email, hash, secret } = configuration(env);
    try {
      if (!authorization?.startsWith("Bearer ")) throw Error("Sessão ausente");
      const decoded = jwt.verify(authorization.slice(7), secret, {
        algorithms: ["HS256"], audience, subject: email,
      });
      if (decoded.authVersion === version(hash)) return email;
    } catch {}
    fail("Entre com a conta de administração da plataforma.", 401);
  }

  return { login, authenticate };
}

module.exports = { createAuth };
