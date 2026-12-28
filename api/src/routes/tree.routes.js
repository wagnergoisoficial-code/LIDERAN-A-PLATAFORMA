const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const tree = require('../modules/tree/tree.service');
const { tr, trKey } = require('../shared/i18n');

// Árvore da Mocidade: "Quem te trouxe?", confirmações, o bloco do perfil e a árvore da liderança
const router = express.Router();
router.use(authMiddleware);

const handle = (fn) => async (req, res, next) => {
  try { await fn(req, res); } catch (error) { next(error); }
};
const limiter = (name, windowMs, limit, message) => rateLimit({
  windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: (req) => `${name}:${req.user.id}`,
  message: { success: false, message, statusCode: 429 },
});
const originLimiter = limiter('tree-origin', 60 * 60 * 1000, 20, trKey('Muitas respostas seguidas. Espere um pouco.'));
const device = (req) => req.get('x-device') || null;

router.get('/', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await tree.state(req.user, device(req)) });
}));
router.get('/people', handle(async (req, res) => {
  res.json({ success: true, data: await tree.people(req.user, req.query.q) });
}));
router.post('/origin', originLimiter, handle(async (req, res) => {
  res.json({ success: true, data: await tree.choose(req.user, req.body || {}, device(req)) });
}));
router.post('/requests/:id', handle(async (req, res) => {
  res.json({ success: true, data: await tree.answer(req.user, req.params.id, req.body?.yes === true) });
}));
router.get('/user/:userId', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await tree.profile(req.user, req.params.userId) });
}));
router.get('/church', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await tree.church(req.user) });
}));
router.post('/links/:id/remove', handle(async (req, res) => {
  res.json({ success: true, message: tr('Fruto removido'), data: await tree.remove(req.user, req.params.id) });
}));
router.post('/links/:id/release', handle(async (req, res) => {
  res.json({ success: true, message: tr('Fruto liberado'), data: await tree.release(req.user, req.params.id) });
}));

module.exports = router;
