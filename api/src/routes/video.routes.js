const express = require('express');
const service = require('../modules/videos/video.service');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const { tr, trKey } = require('../shared/i18n');

// Vídeos (links do YouTube): enviar, aprovar e ver os de todas as comunidades
const router = express.Router();
const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};

router.use(authMiddleware);

router.get('/', handle(async (req, res) => {
  res.json({ success: true, data: await service.list(req.user) });
}));

router.post('/', handle(async (req, res) => {
  const video = await service.create(req.user, req.body);
  res.status(201).json({
    success: true,
    message: video.status === 'approved' ? tr('Vídeo publicado. A mocidade recebeu o aviso.') : tr('Vídeo enviado: aparece depois de o líder aprovar'),
    data: video,
  });
}));

// Vídeo do celular: links assinados para enviar o arquivo (e a capa) direto ao Spaces
const uploadLimiter = require('express-rate-limit')({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `video-upload:${req.user.id}`,
  message: { success: false, message: trKey('Muitos envios de vídeo seguidos. Espere um pouco.'), statusCode: 429 },
});
router.post('/upload', uploadLimiter, handle(async (req, res) => {
  res.json({ success: true, data: await service.uploadSlot(req.user, req.body || {}) });
}));

// O que a pessoa pode fazer (postar direto, anúncio, fixar)
router.get('/rights', handle(async (req, res) => {
  res.json({ success: true, data: await service.rights(req.user) });
}));

// Quem a liderança liberou para postar direto
router.get('/posters', handle(async (req, res) => {
  res.json({ success: true, data: await service.posters(req.user) });
}));
router.put('/posters/:userId', handle(async (req, res) => {
  const data = await service.setPoster(req.user, req.params.userId, req.body?.allowed);
  res.json({ success: true, message: data.canPostVideo ? tr('{0} pode postar vídeo direto', data.name) : tr('{0} volta a enviar para aprovação', data.name), data });
}));

// Fixar no topo e tirar
router.post('/:id/pin', handle(async (req, res) => {
  res.json({ success: true, message: tr('Vídeo fixado no topo'), data: await service.pin(req.user, req.params.id, true) });
}));
router.delete('/:id/pin', handle(async (req, res) => {
  res.json({ success: true, message: tr('Vídeo desafixado'), data: await service.pin(req.user, req.params.id, false) });
}));

router.patch('/:id', handle(async (req, res) => {
  const video = await service.review(req.user, req.params.id, req.body);
  res.json({ success: true, message: video.status === 'approved' ? tr('Vídeo aprovado') : tr('Vídeo recusado'), data: video });
}));

// Reações e comentários (cada comunidade vê só os seus)
router.post('/:id/react', handle(async (req, res) => {
  res.json({ success: true, data: await service.react(req.user, req.params.id, req.body?.type) });
}));
router.delete('/:id/react', handle(async (req, res) => {
  res.json({ success: true, data: await service.unreact(req.user, req.params.id, req.body?.type || req.query.type) });
}));
router.post('/:id/comments', handle(async (req, res) => {
  res.status(201).json({ success: true, data: await service.comment(req.user, req.params.id, req.body?.content) });
}));
router.delete('/:id/comments/:commentId', handle(async (req, res) => {
  res.json({ success: true, data: await service.deleteComment(req.user, req.params.id, req.params.commentId) });
}));

router.delete('/:id', handle(async (req, res) => {
  await service.remove(req.user, req.params.id);
  res.json({ success: true, message: tr('Vídeo apagado') });
}));

module.exports = router;
