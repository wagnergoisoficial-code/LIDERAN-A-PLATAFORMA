const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const points = require('../modules/points/points.service');
const championNotice = require('../modules/points/champion-notice.service');
const { getChapter } = require('../modules/bible/bible-text');
const plan = require('../modules/bible/plan.service');
const { ValidationError } = require('../shared/errors/AppError');
const { tr, trKey } = require('../shared/i18n');

// Campeonato das igrejas: o placar do mês e os pontos por ler a Bíblia
const router = express.Router();
router.use(authMiddleware);

const handle = (fn) => async (req, res, next) => {
  try { await fn(req, res); } catch (error) { next(error); }
};

router.get('/scoreboard', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await points.scoreboard(req.user, { month: req.query.month }) });
}));

// A igreja campeã do mês que acabou (só nos 3 primeiros dias do mês; depois, null)
router.get('/champion', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const [champ, notice] = await Promise.all([points.champion(req.user), championNotice.preview(req.user)]);
  res.json({ success: true, data: champ && { ...champ, notice } });
}));
// O líder avisa da festa no celular dos jovens: todos (all) ou só os da campeã. Cada grupo, uma vez por mês
router.post('/champion/notice', handle(async (req, res) => {
  res.json({ success: true, data: await championNotice.send(req.user, { all: req.body?.all === true }) });
}));

// Os pontos do mês de quem vê (para o aviso "+3 pontos")
router.get('/me', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await points.me(req.user) });
}));

// O site avisa quando a pessoa leu o capítulo até ao fim (ou ouviu a voz até ao fim): 2 pontos, uma vez por capítulo por dia
const readLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `bible-read:${req.user.id}`,
  message: { success: false, message: trKey('Muitas leituras seguidas.'), statusCode: 429 },
});
router.post('/bible', readLimiter, handle(async (req, res) => {
  const found = getChapter(req.body?.book, req.body?.chapter);
  if (!found) throw new ValidationError(tr('Livro ou capítulo inválido.'));
  const day = points.dayOf();
  const award = await points.award({ userId: req.user.id, action: 'biblia', refId: `${found.book.id}:${found.chapter}:${day}`, day });
  // Plano de leitura: a estrela nova no céu da pessoa. Se falhar, os pontos da leitura já entraram
  const star = await plan.record(req.user, { book: found.book.id, chapter: found.chapter, day })
    .catch((error) => { console.error('Plano de leitura: a estrela não acendeu:', error.message); return null; });
  res.json({ success: true, data: { points: award?.points || 0, congregation: award?.congregation || null, star } });
}));

// Meu dia: o que a própria pessoa fez e o que faltou (?d=AAAA-MM-DD, últimos 7 dias)
router.get('/day', handle(async (req, res) => {
  res.json({ success: true, data: await require('../modules/points/day.service').myDay(req.user, req.query.d) });
}));

// Pontos de cada jovem (liderança e secretaria)
router.get('/members', handle(async (req, res) => {
  res.json({ success: true, data: await points.members(req.user) });
}));
router.get('/members/:id', handle(async (req, res) => {
  res.json({ success: true, data: await points.memberDetail(req.user, req.params.id) });
}));

// Zerar o campeonato (só o líder, escrevendo ZERAR)
router.post('/reset', handle(async (req, res) => {
  const flame = req.body?.flame === true;
  const result = await points.reset(req.user, req.body?.confirm, { flame });
  res.json({ success: true, message: flame ? tr('Pontos e Chama Viva zerados. Tudo recomeçou.') : tr('Pontos zerados. O campeonato recomeçou.'), data: result });
}));

module.exports = router;
