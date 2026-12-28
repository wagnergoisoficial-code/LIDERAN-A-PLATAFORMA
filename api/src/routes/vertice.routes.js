const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const vertice = require('../modules/vertice/vertice.service');
const { tr, trKey } = require('../shared/i18n');

// Vértice (conselho jovem): ideias com votação e post especial no topo do feed
const router = express.Router();
router.use(authMiddleware);

const handle = (fn) => async (req, res, next) => {
  try { await fn(req, res); } catch (error) { next(error); }
};
const voteLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `idea-vote:${req.user.id}`,
  message: { success: false, message: trKey('Muitos votos seguidos. Espere um pouco.'), statusCode: 429 },
});

router.get('/ideas', handle(async (req, res) => {
  res.json({ success: true, data: await vertice.listIdeas(req.user) });
}));
router.post('/ideas', handle(async (req, res) => {
  res.status(201).json({ success: true, message: tr('Ideia publicada. A votação fica aberta 7 dias.'), data: await vertice.createIdea(req.user, req.body) });
}));
router.post('/ideas/:id/vote', voteLimiter, handle(async (req, res) => {
  res.json({ success: true, data: await vertice.vote(req.user, req.params.id, req.body?.value) });
}));
router.post('/ideas/:id/decide', handle(async (req, res) => {
  res.json({ success: true, message: tr('Resposta publicada'), data: await vertice.decide(req.user, req.params.id, req.body) });
}));
router.delete('/ideas/:id', handle(async (req, res) => {
  await vertice.removeIdea(req.user, req.params.id);
  res.json({ success: true, message: tr('Ideia apagada') });
}));

router.get('/highlight', handle(async (req, res) => {
  res.json({ success: true, data: await vertice.activeHighlight(req.user) });
}));
router.post('/highlight', handle(async (req, res) => {
  res.status(201).json({ success: true, message: tr('Post especial no topo do feed por 3 dias'), data: await vertice.createHighlight(req.user, req.body) });
}));
router.post('/highlight/:id/end', handle(async (req, res) => {
  await vertice.endHighlight(req.user, req.params.id);
  res.json({ success: true, message: tr('Post especial tirado do topo') });
}));

module.exports = router;
