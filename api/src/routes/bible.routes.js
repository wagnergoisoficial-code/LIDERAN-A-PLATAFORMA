const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const marks = require('../modules/bible/marks.service');
const tts = require('../modules/bible/tts.service');

// Bíblia: grifos e anotações pessoais e o áudio dos capítulos com voz humana
const router = express.Router();
const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};

router.use(authMiddleware);

// Grifos e anotações da pessoa: de um capítulo (?book=JHN&chapter=3) ou de toda a Bíblia (sem parâmetros)
router.get('/marks', handle(async (req, res) => {
  const { book, chapter } = req.query;
  const filter = book === undefined && chapter === undefined ? {} : { book, chapter };
  res.json({ success: true, data: { marks: await marks.list(req.user, filter) } });
}));

// Grifar ou tirar o grifo: { book, chapter, verses: [16, 17], color: 'amarelo' | null }
router.put('/marks/highlight', handle(async (req, res) => {
  res.json({ success: true, data: { marks: await marks.highlight(req.user, req.body || {}) } });
}));

// Anotação de um versículo: { book, chapter, verse, note } (texto vazio apaga)
router.put('/marks/note', handle(async (req, res) => {
  res.json({ success: true, data: { marks: await marks.annotate(req.user, req.body || {}) } });
}));

// Cada pessoa pede no máximo alguns capítulos por hora: gravar um capítulo novo custa ao Google
const audioLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `bible-audio:${req.user.id}`,
  message: { success: false, message: 'Muitos capítulos em pouco tempo. Tente de novo mais tarde.', statusCode: 429 },
});

// Áudio do capítulo (MP3). 503 com code TTS_OFF ou TTS_LIMIT: o site avisa que a voz não está disponível.
router.get('/audio/:book/:chapter', audioLimiter, handle(async (req, res) => {
  const audio = await tts.getChapterAudio(req.params.book, req.params.chapter);
  res.set({
    'Content-Type': audio.mimeType,
    'Content-Length': audio.data.length,
    'Cache-Control': 'private, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(audio.data);
}));

module.exports = router;
