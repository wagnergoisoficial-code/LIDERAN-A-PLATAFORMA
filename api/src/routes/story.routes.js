const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const { uploadImageMiddleware } = require('../shared/middlewares/upload.middleware');
const stories = require('../modules/stories/story.service');
const { tr, trKey } = require('../shared/i18n');

// Stories de 24 horas: a barra do feed, postar (foto ou texto), visto por e apagar
const router = express.Router();
router.use(authMiddleware);

const handle = (fn) => async (req, res, next) => {
  try { await fn(req, res); } catch (error) { next(error); }
};
const postLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: (req) => `story:${req.user.id}`,
  message: { success: false, message: trKey('Muitos stories seguidos. Espere um pouco.'), statusCode: 429 },
});
// Antes de guardar a foto: só quem pode postar envia
const canPost = (req, res, next) => (stories.canPost(req.user)
  ? next()
  : res.status(403).json({ success: false, message: tr('Os stories são para os jovens da comunidade'), statusCode: 403 }));

const musicLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: (req) => `story-music:${req.user.id}`,
  message: { success: false, message: trKey('Muitas buscas de música. Espere um pouco.'), statusCode: 429 },
});

// Música: a biblioteca do culto e a busca no Openverse (licença cc0 ou by)
router.get('/music', handle(async (req, res) => {
  res.set('Cache-Control', 'private, max-age=3600');
  res.json({ success: true, data: stories.musicLibrary() });
}));
router.get('/music/suggestions', handle(async (req, res) => {
  res.set('Cache-Control', 'private, max-age=1800');
  res.json({ success: true, data: await stories.musicSuggestions() });
}));
router.get('/music/search', musicLimiter, handle(async (req, res) => {
  res.json({ success: true, data: await stories.searchMusic(req.query.q) });
}));

router.get('/', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await stories.list(req.user) });
}));
router.post('/', postLimiter, canPost, uploadImageMiddleware, handle(async (req, res) => {
  const data = await stories.create(req.user, req.body || {}, req.uploadedImageUrl || null);
  res.status(201).json({ success: true, message: tr('Story publicado'), data });
}));
router.post('/:id/view', handle(async (req, res) => {
  res.json({ success: true, data: await stories.view(req.user, req.params.id) });
}));
router.get('/:id/views', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await stories.viewers(req.user, req.params.id) });
}));
// Curtir, reagir, comentar e repostar (com limite, para ninguém encher o story de alguém)
const interactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 150,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `story-interact:${req.user.id}`,
  message: { success: false, message: trKey('Muitas interações seguidas. Espere um pouco.'), statusCode: 429 },
});
router.post('/:id/reactions', interactLimiter, handle(async (req, res) => {
  res.json({ success: true, data: await stories.react(req.user, req.params.id, req.body?.type) });
}));
router.delete('/:id/reactions/:type', handle(async (req, res) => {
  res.json({ success: true, data: await stories.unreact(req.user, req.params.id, req.params.type) });
}));
router.get('/:id/comments', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await stories.comments(req.user, req.params.id) });
}));
router.post('/:id/comments', interactLimiter, handle(async (req, res) => {
  res.status(201).json({ success: true, data: await stories.comment(req.user, req.params.id, req.body?.text) });
}));
router.delete('/comments/:commentId', handle(async (req, res) => {
  res.json({ success: true, data: await stories.removeComment(req.user, req.params.commentId) });
}));
router.post('/:id/repost', interactLimiter, handle(async (req, res) => {
  res.status(201).json({ success: true, message: tr('Repostado no seu story'), data: await stories.repost(req.user, req.params.id) });
}));
router.delete('/:id', handle(async (req, res) => {
  res.json({ success: true, message: tr('Story apagado'), data: await stories.remove(req.user, req.params.id) });
}));

module.exports = router;
