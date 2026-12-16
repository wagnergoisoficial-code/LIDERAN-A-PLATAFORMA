const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const { uploadImageMiddleware } = require('../shared/middlewares/upload.middleware');
const stories = require('../modules/stories/story.service');

// Stories de 24 horas: a barra do feed, postar (foto ou texto), visto por e apagar
const router = express.Router();
router.use(authMiddleware);

const handle = (fn) => async (req, res, next) => {
  try { await fn(req, res); } catch (error) { next(error); }
};
const postLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: (req) => `story:${req.user.id}`,
  message: { success: false, message: 'Muitos stories seguidos. Espere um pouco.', statusCode: 429 },
});
// Antes de guardar a foto: só quem pode postar envia
const canPost = (req, res, next) => (stories.canPost(req.user)
  ? next()
  : res.status(403).json({ success: false, message: 'Os stories são para os jovens da comunidade', statusCode: 403 }));

router.get('/', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await stories.list(req.user) });
}));
router.post('/', postLimiter, canPost, uploadImageMiddleware, handle(async (req, res) => {
  const data = await stories.create(req.user, req.body || {}, req.uploadedImageUrl || null);
  res.status(201).json({ success: true, message: 'Story publicado', data });
}));
router.post('/:id/view', handle(async (req, res) => {
  res.json({ success: true, data: await stories.view(req.user, req.params.id) });
}));
router.get('/:id/views', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await stories.viewers(req.user, req.params.id) });
}));
router.delete('/:id', handle(async (req, res) => {
  res.json({ success: true, message: 'Story apagado', data: await stories.remove(req.user, req.params.id) });
}));

module.exports = router;
