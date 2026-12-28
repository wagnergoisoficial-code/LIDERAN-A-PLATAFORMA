const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const activity = require('../modules/activity/activity.service');
const { trKey } = require('../shared/i18n');

// Medição de uso: o que apareceu no feed de cada pessoa e a tela de atividade da liderança
const router = express.Router();
router.use(authMiddleware);

const handle = (fn) => async (req, res, next) => {
  try { await fn(req, res); } catch (error) { next(error); }
};
// O feed manda em lotes, a cada poucos segundos: este limite só barra abuso
const viewsLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `feed-views:${req.user.id}`,
  message: { success: false, message: trKey('Muitos pedidos. Espere um pouco.'), statusCode: 429 },
});

router.post('/views', viewsLimiter, handle(async (req, res) => {
  res.json({ success: true, data: await activity.recordViews(req.user, req.body?.items) });
}));
router.get('/views', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await activity.myViews(req.user) });
}));
router.get('/church', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await activity.churchOverview(req.user) });
}));

module.exports = router;
