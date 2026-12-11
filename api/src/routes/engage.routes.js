const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const dailyQuestion = require('../modules/engage/daily-question.service');
const liveCode = require('../modules/engage/live-code.service');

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
const claimLimiter = limiter('live-claim', 10 * 60 * 1000, 8, 'Muitas tentativas. Espere uns minutos e ouça a palavra na live.');
const answerLimiter = limiter('daily-answer', 60 * 1000, 20, 'Muitas respostas seguidas. Espere um pouco.');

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
  res.status(201).json({ success: true, message: 'Pergunta agendada', data: await dailyQuestion.schedule(req.user, req.body) });
}));
router.delete('/daily-question/:id', handle(async (req, res) => {
  await dailyQuestion.remove(req.user, req.params.id);
  res.json({ success: true, message: 'Pergunta apagada' });
}));

router.get('/live', handle(async (req, res) => {
  res.json({ success: true, data: await liveCode.active(req.user) });
}));
router.post('/live', handle(async (req, res) => {
  res.status(201).json({ success: true, message: 'Palavra-código criada. A comunidade foi avisada.', data: await liveCode.create(req.user, req.body) });
}));
router.post('/live/claim', claimLimiter, handle(async (req, res) => {
  res.json({ success: true, data: await liveCode.claim(req.user, req.body?.code) });
}));
router.post('/live/:id/end', handle(async (req, res) => {
  await liveCode.end(req.user, req.params.id);
  res.json({ success: true, message: 'Palavra-código encerrada' });
}));

module.exports = router;
