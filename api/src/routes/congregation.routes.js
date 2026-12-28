const express = require('express');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const service = require('../modules/congregations/congregation.service');
const { tr } = require('../shared/i18n');

// Igrejas da comunidade: a lista e o campeonato são para todos os membros;
// criar, renomear, apagar e dizer a igreja de cada jovem é da secretaria (e da liderança)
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

// Campeonato do mês (?month=2026-12): percentagem de presença de cada igreja
router.get('/ranking', handle(async (req, res) => {
  res.json({ success: true, data: await service.ranking(req.user, req.query.month) });
}));

// O jovem escolhe a sua igreja (só se ainda não tiver)
router.put('/mine', handle(async (req, res) => {
  res.json({ success: true, message: tr('Igreja escolhida'), data: await service.chooseMine(req.user, req.body?.congregationId) });
}));

router.post('/', handle(async (req, res) => {
  res.status(201).json({ success: true, message: tr('Igreja criada'), data: await service.create(req.user, req.body) });
}));

router.put('/members/:memberId', handle(async (req, res) => {
  res.json({ success: true, message: tr('Igreja do membro atualizada'), data: await service.assign(req.user, req.params.memberId, req.body?.congregationId) });
}));

// Pontuar junto com outra igreja no placar (targetId vazio: sozinha)
router.put('/:id/score-with', handle(async (req, res) => {
  res.json({ success: true, message: tr('Placar atualizado'), data: await service.scoreWith(req.user, req.params.id, req.body?.targetId || null) });
}));

router.put('/:id', handle(async (req, res) => {
  res.json({ success: true, message: tr('Igreja atualizada'), data: await service.rename(req.user, req.params.id, req.body) });
}));

router.delete('/:id', handle(async (req, res) => {
  await service.remove(req.user, req.params.id);
  res.json({ success: true, message: tr('Igreja apagada. Os jovens dela ficaram sem igreja.') });
}));

module.exports = router;
