const express = require('express');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const titles = require('../modules/cargos/cargo-title.service');
const { tr } = require('../shared/i18n');

// "Qual é o seu cargo?": o pedido da pessoa e a aprovação da liderança
const router = express.Router();
router.use(authMiddleware);

const handle = (fn) => async (req, res, next) => {
  try { await fn(req, res); } catch (error) { next(error); }
};

router.get('/options', (req, res) => {
  res.json({ success: true, data: Object.entries(titles.TITLES).map(([value, t]) => ({ value, label: titles.labelOf(value), panel: t.cargo })) });
});
router.post('/request', handle(async (req, res) => {
  const data = await titles.requestTitle(req.user, req.body?.title);
  res.json({ success: true, message: data.cargoRequest ? tr('Pedido enviado à liderança') : tr('Resposta guardada'), data });
}));
router.get('/requests', handle(async (req, res) => {
  res.json({ success: true, data: await titles.listRequests(req.user) });
}));
router.post('/requests/:memberId/approve', handle(async (req, res) => {
  res.json({ success: true, message: tr('Cargo aprovado'), data: await titles.approve(req.user, req.params.memberId) });
}));
router.post('/requests/:memberId/reject', handle(async (req, res) => {
  res.json({ success: true, message: tr('Pedido recusado'), data: await titles.reject(req.user, req.params.memberId) });
}));
router.delete('/title/:memberId', handle(async (req, res) => {
  res.json({ success: true, message: tr('Cargos retirados do perfil'), data: await titles.clearTitle(req.user, req.params.memberId) });
}));
// Até 3 cargos por jovem: a liderança dá ou tira um cargo de cada vez
router.post('/members/:memberId/titles', handle(async (req, res) => {
  res.json({ success: true, message: tr('Cargo dado'), data: await titles.addTitle(req.user, req.params.memberId, req.body?.title) });
}));
router.delete('/members/:memberId/titles/:title', handle(async (req, res) => {
  res.json({ success: true, message: tr('Cargo retirado'), data: await titles.clearTitle(req.user, req.params.memberId, req.params.title) });
}));

module.exports = router;
