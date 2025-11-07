const jwt = require('jsonwebtoken');

exports.authenticate = (req, res, next) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).send('Token não informado');
  try {
    const decoded = jwt.verify(auth.split(' ')[1], process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch {
    res.status(401).send('Token inválido');
  }
};

exports.authorize = (roles = []) => (req, res, next) => {
  if (roles.length && !roles.includes(req.user.role)) return res.status(403).send('Acesso negado');
  next();
};
