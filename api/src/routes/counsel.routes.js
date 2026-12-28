const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const counsel = require('../modules/counsel/counsel.service');
const { tr, trKey } = require('../shared/i18n');

// "Precisa conversar?": a lista de conselheiros, o pedido de conversa e o relatório do líder
const router = express.Router();
router.use(authMiddleware);

const handle = (fn) => async (req, res, next) => {
  try { await fn(req, res); } catch (error) { next(error); }
};
const askLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `counsel:${req.user.id}`,
  message: { success: false, message: trKey('Muitos pedidos seguidos. Continue a conversa pelas Mensagens.'), statusCode: 429 },
});

router.get('/counselors', handle(async (req, res) => {
  res.json({ success: true, data: await counsel.counselors(req.user) });
}));
router.post('/', askLimiter, handle(async (req, res) => {
  res.status(201).json({ success: true, message: tr('Mensagem enviada'), data: await counsel.ask(req.user, req.body) });
}));
router.get('/manage', handle(async (req, res) => {
  res.json({ success: true, data: await counsel.manage(req.user) });
}));
router.put('/counselors/:userId', handle(async (req, res) => {
  res.json({ success: true, data: await counsel.setCounselor(req.user, req.params.userId, req.body?.counselor) });
}));
router.get('/report', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await counsel.report(req.user, { quarter: req.query.quarter }) });
}));

module.exports = router;
