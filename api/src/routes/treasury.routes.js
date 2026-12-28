const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const { documentUpload } = require('../shared/middlewares/document-upload.middleware');
const service = require('../modules/treasury/treasury.service');
const { tr, trKey } = require('../shared/i18n');

// Tesouraria para todos: campanhas abertas (termómetro) e "Já doei".
// Para a tesouraria e a liderança: criar campanhas e confirmar as doações avisadas.
const router = express.Router();
const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};

router.use(authMiddleware);

// Avisos de doação: no máximo 20 por hora por pessoa
const claimLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `claim:${req.user.id}`,
  message: { success: false, message: trKey('Muitos avisos de doação em pouco tempo. Tente mais tarde.'), statusCode: 429 },
});

/* Membros */
router.get('/campaigns', handle(async (req, res) => {
  res.json({ success: true, data: await service.activeCampaigns(req.user) });
}));
router.get('/claims/mine', handle(async (req, res) => {
  res.json({ success: true, data: await service.myClaims(req.user) });
}));
router.post('/claims', claimLimiter, documentUpload(['proof']), handle(async (req, res) => {
  const claim = await service.createClaim(req.user, req.body, req.documents[0]);
  res.status(201).json({ success: true, message: tr('Obrigado! A tesouraria vai confirmar a sua doação.'), data: claim });
}));
router.get('/claims/:id/proof', handle(async (req, res) => {
  const proof = await service.claimProof(req.user, req.params.id);
  res.set({ 'Content-Type': proof.mimeType, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }); // idioma-ok
  res.send(Buffer.from(proof.data));
}));

/* Tesouraria e liderança */
router.get('/campaigns/all', handle(async (req, res) => {
  res.json({ success: true, data: await service.listCampaigns(req.user) });
}));
router.post('/campaigns', handle(async (req, res) => {
  res.status(201).json({ success: true, message: tr('Campanha criada'), data: await service.createCampaign(req.user, req.body) });
}));
router.put('/campaigns/:id', handle(async (req, res) => {
  const campaign = await service.updateCampaign(req.user, req.params.id, req.body);
  res.json({ success: true, message: campaign.closedAt ? tr('Campanha fechada') : tr('Campanha atualizada'), data: campaign });
}));
router.get('/claims', handle(async (req, res) => {
  res.json({ success: true, data: await service.listClaims(req.user, req.query.status || 'pending') });
}));
router.post('/claims/:id/confirm', handle(async (req, res) => {
  res.json({ success: true, message: tr('Doação confirmada e lançada'), data: await service.confirmClaim(req.user, req.params.id, req.body) });
}));
router.post('/claims/:id/reject', handle(async (req, res) => {
  res.json({ success: true, message: tr('Doação não confirmada'), data: await service.rejectClaim(req.user, req.params.id, req.body) });
}));

module.exports = router;
