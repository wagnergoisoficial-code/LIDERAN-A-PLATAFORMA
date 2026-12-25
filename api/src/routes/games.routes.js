const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const quiz = require('../modules/games/quiz.service');
const duels = require('../modules/games/duel.service');

// Jogos: por enquanto o Quiz da Bíblia (níveis, rodada, pergunta da vez e resposta)
const router = express.Router();
router.use(authMiddleware);

const handle = (fn) => async (req, res, next) => {
  try { await fn(req, res); } catch (error) { next(error); }
};
// Uma rodada tem 10 respostas; isto só barra robôs
const playLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `quiz:${req.user.id}`,
  message: { success: false, message: 'Muitas jogadas seguidas. Espere um pouco.', statusCode: 429 },
});

router.get('/quiz', handle(async (req, res) => res.json({ success: true, data: await quiz.status(req.user) })));
router.post('/quiz/rounds', playLimiter, handle(async (req, res) => {
  res.status(201).json({ success: true, data: await quiz.start(req.user, req.body?.level) });
}));
router.get('/quiz/rounds/:id/question', playLimiter, handle(async (req, res) => {
  res.json({ success: true, data: await quiz.next(req.user, req.params.id) });
}));
router.post('/quiz/rounds/:id/answer', playLimiter, handle(async (req, res) => {
  const choice = req.body?.choice === null || req.body?.choice === undefined ? null : Number(req.body.choice);
  res.json({ success: true, data: await quiz.answer(req.user, req.params.id, choice) });
}));

// Duelo bíblico
router.get('/duels', handle(async (req, res) => res.json({ success: true, data: await duels.list(req.user) })));
router.get('/duels/people', handle(async (req, res) => res.json({ success: true, data: await duels.people(req.user) })));
router.post('/duels', playLimiter, handle(async (req, res) => {
  res.status(201).json({ success: true, data: await duels.create(req.user, { opponentId: req.body?.opponentId, level: req.body?.level }) });
}));
router.post('/duels/:id/play', playLimiter, handle(async (req, res) => res.json({ success: true, data: await duels.play(req.user, req.params.id) })));
router.post('/duels/:id/decline', handle(async (req, res) => res.json({ success: true, data: await duels.decline(req.user, req.params.id) })));

module.exports = router;
