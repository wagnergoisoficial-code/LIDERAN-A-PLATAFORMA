const express = require('express');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const push = require('../modules/push/push.service');
const { perLang, tr } = require('../shared/i18n');

// Notificações no celular: a chave pública, ativar e desativar no aparelho, e um teste
const router = express.Router();

const handle = (fn) => async (req, res, next) => {
  try { await fn(req, res); } catch (error) { next(error); }
};

router.get('/public-key', handle(async (req, res) => {
  res.json({ success: true, data: { publicKey: await push.publicKey() } });
}));

router.use(authMiddleware);
router.post('/subscribe', handle(async (req, res) => {
  await push.subscribe(req.user, req.body?.subscription, req.get('user-agent'));
  res.status(201).json({ success: true, message: tr('Notificações ativadas neste aparelho') });
}));
router.post('/unsubscribe', handle(async (req, res) => {
  await push.unsubscribe(req.user, req.body?.endpoint);
  res.json({ success: true, message: tr('Notificações desativadas neste aparelho') });
}));
router.post('/test', handle(async (req, res) => {
  const result = await push.sendToUsers([req.user.id], perLang(() => ({ title: tr('Fourux'), body: tr('As notificações estão funcionando neste aparelho ✅'), url: '/' })));
  res.json({ success: true, data: result });
}));

module.exports = router;
