const express = require('express');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const { getPrismaClient } = require('../config/database');
const { ValidationError } = require('../shared/errors/AppError');
const { isLang, tr } = require('../shared/i18n');

// Português ou inglês: guardado na conta, para valer em qualquer aparelho e nos avisos do celular
const languageRoute = express.Router();

languageRoute.put('/language', authMiddleware, async (req, res, next) => {
  try {
    const language = req.body?.language;
    if (!isLang(language)) throw new ValidationError(tr('Escolha português ou inglês'));
    await getPrismaClient().user.update({ where: { id: req.user.id }, data: { language } });
    res.json({ success: true, data: { language } });
  } catch (error) {
    next(error);
  }
});

module.exports = languageRoute;
