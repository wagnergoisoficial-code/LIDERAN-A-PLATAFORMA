const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const checkin = require('../modules/congregations/checkin.service');

// O jovem leu o QR da chamada: marca a presença dele
const router = express.Router();

// Sem conta aberta no celular: troca o QR (que muda a cada 30 s) por um bilhete de 15 minutos
const ticketLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 300, // a igreja inteira pode estar no mesmo Wi-Fi (mesmo IP)
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Muitas tentativas. Espere um pouco.', statusCode: 429 },
});
router.post('/ticket', ticketLimiter, async (req, res, next) => {
  try {
    res.json({ success: true, data: await checkin.issueTicket(req.body?.rollCallId, req.body?.token) });
  } catch (error) {
    next(error);
  }
});

router.use(authMiddleware);

const checkinLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `checkin:${req.user.id}`,
  message: { success: false, message: 'Muitas tentativas. Espere um pouco.', statusCode: 429 },
});

router.post('/checkin', checkinLimiter, async (req, res, next) => {
  try {
    const data = await checkin.checkIn(req.user, req.body?.rollCallId, req.body?.token, Date.now(), req.body?.ticket);
    res.json({ success: true, message: data.alreadyMarked ? 'A sua presença já estava marcada' : 'Presença marcada!', data });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
