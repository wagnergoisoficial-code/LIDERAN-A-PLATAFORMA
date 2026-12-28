const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const quiz = require('../modules/games/quiz.service');
const duel = require('../modules/games/duel.service');
const canaa = require('../modules/games/canaa.service');

// Jogos: Quiz da Bíblia (níveis, rodada, pergunta da vez e resposta), Duelo de igrejas ao vivo e Conquista de Canaã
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

// Duelo de igrejas ao vivo. Cada celular pergunta o estado de 1 em 1 a 2 em 2 segundos: o limite é por pessoa,
// porque numa reunião todos usam a mesma internet da igreja (o limite geral, por IP, não conta estes pedidos).
const duelLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 150,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `duelo:${req.user.id}`,
  message: { success: false, message: 'Muitos pedidos seguidos. Espere um pouco.', statusCode: 429 },
});
router.use('/duel', duelLimiter, (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.get('/duel', handle(async (req, res) => res.json({ success: true, data: await duel.lobby(req.user) })));
router.post('/duel', handle(async (req, res) => {
  res.status(201).json({ success: true, data: await duel.create(req.user, { rivalId: req.body?.rivalId, level: req.body?.level ?? 0 }) });
}));
router.get('/duel/:id', handle(async (req, res) => res.json({ success: true, data: await duel.state(req.user, req.params.id) })));
router.post('/duel/:id/join', handle(async (req, res) => res.json({ success: true, data: await duel.join(req.user, req.params.id) })));
router.post('/duel/:id/start', handle(async (req, res) => res.json({ success: true, data: await duel.start(req.user, req.params.id) })));
router.post('/duel/:id/leave', handle(async (req, res) => res.json({ success: true, data: await duel.leave(req.user, req.params.id) })));
router.post('/duel/:id/answer', handle(async (req, res) => {
  res.json({ success: true, data: await duel.answer(req.user, req.params.id, { index: req.body?.index, choice: req.body?.choice }) });
}));

// Conquista de Canaã: uma jogada por noite. Limite por pessoa, como no duelo.
const canaaLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `canaa:${req.user.id}`,
  message: { success: false, message: 'Muitos pedidos seguidos. Espere um pouco.', statusCode: 429 },
});
router.use('/canaa', canaaLimiter, (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.get('/canaa', handle(async (req, res) => res.json({ success: true, data: await canaa.view(req.user) })));
router.post('/canaa/play', handle(async (req, res) => {
  res.json({ success: true, data: await canaa.play(req.user, { land: req.body?.land, card: req.body?.card, night: req.body?.night }) });
}));
router.post('/canaa/start', handle(async (req, res) => {
  res.status(201).json({ success: true, data: await canaa.start(req.user, { teamA: req.body?.teamA, teamB: req.body?.teamB, hour: req.body?.hour, repeat: req.body?.repeat }) });
}));
// A partida entre jovens da mesma igreja (5 contra 5), ao lado da semana entre as igrejas
router.get('/canaa/partida', handle(async (req, res) => res.json({ success: true, data: await canaa.view(req.user, { match: true }) })));
router.post('/canaa/partida/join', handle(async (req, res) => res.json({ success: true, data: await canaa.joinMatch(req.user) })));
router.post('/canaa/partida/leave', handle(async (req, res) => res.json({ success: true, data: await canaa.leaveMatch(req.user) })));
router.post('/canaa/partida/play', handle(async (req, res) => {
  res.json({ success: true, data: await canaa.play(req.user, { land: req.body?.land, card: req.body?.card, night: req.body?.night }, { match: true }) });
}));
router.post('/canaa/repeat', handle(async (req, res) => res.json({ success: true, data: await canaa.setRepeat(req.user, req.body?.repeat) })));

module.exports = router;
