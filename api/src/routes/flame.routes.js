const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const flame = require('../modules/flame/flame.service');
const { tr, trKey } = require('../shared/i18n');

// Chama Viva: a dupla ou o grupo, a missão do dia, convites, "Chamar", ranking e o bloco do perfil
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
const inviteLimiter = limiter('flame-invite', 60 * 60 * 1000, 20, trKey('Muitos convites seguidos. Espere um pouco.'));

router.get('/', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await flame.state(req.user) });
}));
router.get('/verse', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await flame.verseCard(req.user) });
}));
router.post('/verse', handle(async (req, res) => {
  res.json({ success: true, data: await flame.readVerse(req.user) });
}));
router.get('/candidates', handle(async (req, res) => {
  res.json({ success: true, data: await flame.candidates(req.user) });
}));
router.get('/ranking', handle(async (req, res) => {
  res.json({ success: true, data: await flame.ranking(req.user) });
}));
router.get('/user/:userId', handle(async (req, res) => {
  res.json({ success: true, data: await flame.profile(req.user, req.params.userId) });
}));
router.post('/invite', inviteLimiter, handle(async (req, res) => {
  res.status(201).json({ success: true, message: tr('Convite enviado'), data: await flame.invite(req.user, req.body?.userId) });
}));
router.post('/:id/accept', handle(async (req, res) => {
  const data = await flame.accept(req.user, req.params.id);
  res.json({ success: true, message: data.started ? tr('A chama de vocês começa hoje! Façam a missão de 1 minuto.') : tr('Você entrou no grupo'), data });
}));
router.post('/:id/decline', handle(async (req, res) => {
  await flame.decline(req.user, req.params.id);
  res.json({ success: true, message: tr('Convite recusado') });
}));
router.post('/:id/cancel', handle(async (req, res) => {
  await flame.cancel(req.user, req.params.id);
  res.json({ success: true, message: tr('Convite cancelado') });
}));
router.post('/:id/end', handle(async (req, res) => {
  const data = await flame.end(req.user, req.params.id);
  res.json({ success: true, message: data.left ? tr('Você saiu do grupo') : tr('Dupla encerrada'), data });
}));
router.post('/:id/remove', handle(async (req, res) => {
  res.json({ success: true, message: tr('A pessoa saiu do grupo'), data: await flame.remove(req.user, req.params.id, String(req.body?.userId || '')) });
}));
router.post('/:id/relight', handle(async (req, res) => {
  res.json({ success: true, data: await flame.relight(req.user, req.params.id) });
}));
router.post('/:id/nudge', handle(async (req, res) => {
  res.json({ success: true, message: tr('Aviso enviado'), data: await flame.nudge(req.user, req.params.id) });
}));

module.exports = router;
