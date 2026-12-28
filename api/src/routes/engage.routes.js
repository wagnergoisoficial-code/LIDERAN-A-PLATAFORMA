const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const dailyQuestion = require('../modules/engage/daily-question.service');
const liveCode = require('../modules/engage/live-code.service');
const challenge = require('../modules/engage/challenge.service');
const { tr, trKey } = require('../shared/i18n');

// Interação do dia a dia: pergunta do dia e palavra-código da live
const router = express.Router();
router.use(authMiddleware);

const handle = (fn) => async (req, res, next) => {
  try { await fn(req, res); } catch (error) { next(error); }
};
const limiter = (name, windowMs, limit, message) => rateLimit({
  windowMs,
  limit,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `${name}:${req.user.id}`,
  message: { success: false, message, statusCode: 429 },
});
// Contra quem tenta adivinhar a palavra-código
const claimLimiter = limiter('live-claim', 10 * 60 * 1000, 8, trKey('Muitas tentativas. Espere uns minutos e ouça a palavra na live.'));
const answerLimiter = limiter('daily-answer', 60 * 1000, 20, trKey('Muitas respostas seguidas. Espere um pouco.'));

router.get('/daily-question', handle(async (req, res) => {
  res.json({ success: true, data: await dailyQuestion.today(req.user) });
}));
router.post('/daily-question/answer', answerLimiter, handle(async (req, res) => {
  res.json({ success: true, data: await dailyQuestion.answer(req.user, req.body?.option) });
}));
router.get('/daily-question/scheduled', handle(async (req, res) => {
  res.json({ success: true, data: await dailyQuestion.scheduled(req.user) });
}));
router.post('/daily-question', handle(async (req, res) => {
  res.status(201).json({ success: true, message: tr('Pergunta agendada'), data: await dailyQuestion.schedule(req.user, req.body) });
}));
router.delete('/daily-question/:id', handle(async (req, res) => {
  await dailyQuestion.remove(req.user, req.params.id);
  res.json({ success: true, message: tr('Pergunta apagada') });
}));

router.get('/live', handle(async (req, res) => {
  res.json({ success: true, data: await liveCode.active(req.user) });
}));
router.post('/live', handle(async (req, res) => {
  res.status(201).json({ success: true, message: tr('Palavra-código criada. A comunidade foi avisada.'), data: await liveCode.create(req.user, req.body) });
}));
router.post('/live/claim', claimLimiter, handle(async (req, res) => {
  res.json({ success: true, data: await liveCode.claim(req.user, req.body?.code) });
}));
router.post('/live/:id/end', handle(async (req, res) => {
  await liveCode.end(req.user, req.params.id);
  res.json({ success: true, message: tr('Palavra-código encerrada') });
}));

// Desafio do dia (6h às 21h): o do jovem, o cronômetro da oração, cumprir; a liderança e o Vértice agendam
const challengeLimiter = limiter('challenge', 60 * 1000, 20, trKey('Muitas tentativas seguidas. Espere um pouco.'));
router.get('/challenge', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await challenge.today(req.user) });
}));
router.post('/challenge/start', challengeLimiter, handle(async (req, res) => {
  res.json({ success: true, data: await challenge.start(req.user) });
}));
router.post('/challenge/complete', challengeLimiter, handle(async (req, res) => {
  res.json({ success: true, data: await challenge.complete(req.user, req.body || {}) });
}));
router.get('/challenge/scheduled', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await challenge.scheduled(req.user) });
}));
router.post('/challenge', handle(async (req, res) => {
  res.json({ success: true, message: tr('Desafio agendado'), data: await challenge.schedule(req.user, req.body || {}) });
}));
router.delete('/challenge/:id', handle(async (req, res) => {
  res.json({ success: true, message: tr('Desafio apagado'), data: await challenge.remove(req.user, req.params.id) });
}));

module.exports = router;
