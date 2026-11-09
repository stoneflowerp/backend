function rateLimit() {
  let resetAt = 0;
  let attempts = 0;
  return (_req, res, next) => {
    if (Date.now() >= resetAt) {
      attempts = 0;
      resetAt = Date.now() + 60000;
    }
    if (++attempts > 30) return res.status(429).json({ error: "Muitas tentativas. Aguarde um minuto." });
    next();
  };
}

module.exports = { rateLimit };
