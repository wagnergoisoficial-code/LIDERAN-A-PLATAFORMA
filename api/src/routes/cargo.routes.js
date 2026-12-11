const express = require('express');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const titles = require('../modules/cargos/cargo-title.service');

// "Qual é o seu cargo?": o pedido da pessoa e a aprovação da liderança
const router = express.Router();
router.use(authMiddleware);

const handle = (fn) => async (req, res, next) => {
  try { await fn(req, res); } catch (error) { next(error); }
};

router.get('/options', (req, res) => {
  res.json({ success: true, data: Object.entries(titles.TITLES).map(([value, t]) => ({ value, label: t.label, panel: t.cargo })) });
});
router.post('/request', handle(async (req, res) => {
  const data = await titles.requestTitle(req.user, req.body?.title);
  res.json({ success: true, message: data.cargoRequest ? 'Pedido enviado à liderança' : 'Resposta guardada', data });
}));
router.get('/requests', handle(async (req, res) => {
  res.json({ success: true, data: await titles.listRequests(req.user) });
}));
router.post('/requests/:memberId/approve', handle(async (req, res) => {
  res.json({ success: true, message: 'Cargo aprovado', data: await titles.approve(req.user, req.params.memberId) });
}));
router.post('/requests/:memberId/reject', handle(async (req, res) => {
  res.json({ success: true, message: 'Pedido recusado', data: await titles.reject(req.user, req.params.memberId) });
}));
router.delete('/title/:memberId', handle(async (req, res) => {
  res.json({ success: true, message: 'Título retirado do perfil', data: await titles.clearTitle(req.user, req.params.memberId) });
}));

module.exports = router;
