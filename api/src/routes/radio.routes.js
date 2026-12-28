const express = require('express');
const service = require('../modules/radio/radio.service');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const roleMiddleware = require('../shared/middlewares/role.middleware');
const { tr } = require('../shared/i18n');

// Rádio Fourux: ouvir, pedir oração e louvor; o administrador põe o link e lê os pedidos
const router = express.Router();
const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};
const admin = roleMiddleware('admin');

router.use(authMiddleware);

router.get('/', handle(async (req, res) => {
  res.json({ success: true, data: await service.config() });
}));
router.get('/mine', handle(async (req, res) => {
  res.json({ success: true, data: await service.mine(req.user) });
}));
router.post('/requests', handle(async (req, res) => {
  const data = await service.request(req.user, req.body || {});
  res.status(201).json({ success: true, message: data.kind === 'oracao' ? tr('Pedido de oração enviado para a rádio') : tr('Pedido de louvor enviado para a rádio'), data });
}));

router.get('/requests', admin, handle(async (req, res) => {
  res.json({ success: true, data: await service.list({ status: req.query.status }) });
}));
router.patch('/requests/:id', admin, handle(async (req, res) => {
  res.json({ success: true, data: await service.mark(req.params.id, req.body?.status) });
}));
router.put('/config', admin, handle(async (req, res) => {
  res.json({ success: true, message: tr('Rádio atualizada'), data: await service.setConfig(req.body || {}) });
}));

module.exports = router;
