const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const checkin = require('../modules/congregations/checkin.service');
const visitors = require('../modules/congregations/visitor.service');
const door = require('../modules/congregations/door.service');
const AuthService = require('../modules/auth/services/AuthService');
const UserRepository = require('../modules/auth/repositories/UserRepository');
const { tr, trKey, trData } = require('../shared/i18n');

// O jovem leu o QR da chamada: marca a presença dele
const router = express.Router();

// Sem conta aberta no celular: troca o QR (que muda a cada 30 s) por um bilhete de 15 minutos
const ticketLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 300, // a igreja inteira pode estar no mesmo Wi-Fi (mesmo IP)
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: trKey('Muitas tentativas. Espere um pouco.'), statusCode: 429 },
});
router.post('/ticket', ticketLimiter, async (req, res, next) => {
  try {
    res.json({ success: true, data: await checkin.issueTicket(req.body?.rollCallId, req.body?.token) });
  } catch (error) {
    next(error);
  }
});

// QR fixo da porta: o nome da igreja e, com o celular perto dela, a chamada de hoje e um bilhete
const doorLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 300, // a igreja inteira pode estar no mesmo Wi-Fi (mesmo IP)
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: trKey('Muitas tentativas. Espere um pouco.'), statusCode: 429 },
});
router.get('/door/:id', doorLimiter, async (req, res, next) => {
  try {
    res.json({ success: true, data: await door.info(req.params.id, req.query?.k) });
  } catch (error) {
    next(error);
  }
});
router.post('/door', doorLimiter, async (req, res, next) => {
  try {
    res.json({ success: true, data: await door.ticket(req.body || {}) });
  } catch (error) {
    next(error);
  }
});

// Visitante (sem conta): nome e quem convidou. A secretaria confirma depois.
const visitorLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 200, // a igreja inteira pode estar no mesmo Wi-Fi
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: trKey('Muitas tentativas. Espere um pouco.'), statusCode: 429 },
});
router.post('/visitor', visitorLimiter, async (req, res, next) => {
  try {
    const call = await checkin.callForTicket(req.body?.rollCallId, { ticket: req.body?.ticket, token: req.body?.token });
    const data = await visitors.registerFromQr(call, req.body);
    res.status(201).json({ success: true, message: tr('Seja bem-vindo!'), data: { name: data.name, title: trData(call.title) } });
  } catch (error) {
    next(error);
  }
});

// Antes de criar a conta pelo QR de uma chamada geral: as igrejas para escolher
router.post('/register-info', ticketLimiter, async (req, res, next) => {
  try {
    const auth = new AuthService(new UserRepository());
    res.json({ success: true, data: await auth.checkInSignupInfo(req.body?.rollCallId, { ticket: req.body?.ticket, token: req.body?.token }) });
  } catch (error) {
    next(error);
  }
});

// Criar a conta no culto, pelo QR: a presença já conta
const registerLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: trKey('Muitos cadastros seguidos. Espere um pouco.'), statusCode: 429 },
});
router.post('/register', registerLimiter, async (req, res, next) => {
  try {
    const auth = new AuthService(new UserRepository());
    const data = await auth.registerByCheckIn(req.body?.rollCallId, req.body);
    await require('../modules/tree/tree.service').rememberDevice(data?.user?.id, req.get('x-device'));
    res.status(201).json({ success: true, message: tr('Conta criada e presença marcada!'), data });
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
  message: { success: false, message: trKey('Muitas tentativas. Espere um pouco.'), statusCode: 429 },
});

router.post('/checkin', checkinLimiter, async (req, res, next) => {
  try {
    const data = await checkin.checkIn(req.user, req.body?.rollCallId, req.body?.token, Date.now(), req.body?.ticket);
    res.json({ success: true, message: data.alreadyMarked ? tr('A sua presença já estava marcada') : tr('Presença marcada!'), data });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
