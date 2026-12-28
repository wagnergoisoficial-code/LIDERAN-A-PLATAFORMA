const express = require('express');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const tags = require('../modules/tags/tag.service');
const { tr } = require('../shared/i18n');

// Marcar pessoas: a lista de quem dá para marcar, as marcações de um perfil e tirar a marcação
const router = express.Router();
router.use(authMiddleware);

const handle = (fn) => async (req, res, next) => {
  try { await fn(req, res); } catch (error) { next(error); }
};

router.get('/people', handle(async (req, res) => res.json({ success: true, data: await tags.people(req.user) })));
router.get('/user/:userId', handle(async (req, res) => res.json({ success: true, data: await tags.ofUser(req.user, req.params.userId) })));
router.delete('/:id', handle(async (req, res) => res.json({ success: true, message: tr('Marcação tirada'), data: await tags.untag(req.user, req.params.id) })));

module.exports = router;
