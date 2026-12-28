const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const resets = require('../modules/auth/password-reset.service');
const { tr, trKey } = require('../shared/i18n');

// Recuperar a senha: a liderança gera o link; o jovem abre o link e cria a senha nova (sem estar logado)
const router = express.Router();
const handle = (fn) => async (req, res, next) => {
  try { await fn(req, res); } catch (error) { next(error); }
};
const tooMany = (message) => ({ success: false, message, statusCode: 429 });
// Quem tenta adivinhar códigos é barrado cedo
const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: tooMany(trKey('Muitas tentativas. Espere 15 minutos e tente de novo.')),
});

router.post('/link/:userId', authMiddleware, handle(async (req, res) => {
  res.status(201).json({ success: true, data: await resets.createLink(req.user, req.params.userId) });
}));
router.get('/check', publicLimiter, handle(async (req, res) => {
  res.json({ success: true, data: await resets.check(req.query.t) });
}));
router.post('/use', publicLimiter, handle(async (req, res) => {
  res.json({ success: true, data: await resets.use(req.body?.token, req.body?.password), message: tr('Senha nova criada') });
}));

module.exports = router;
