const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const marks = require('../modules/bible/marks.service');
const tts = require('../modules/bible/tts.service');
const { trKey } = require('../shared/i18n');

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

// Limite por pessoa: cada capítulo tem várias partes (o que custa ao Google já tem o limite do mês)
const audioLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 600,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `bible-audio:${req.user.id}`,
  message: { success: false, message: trKey('Muitos capítulos em pouco tempo. Tente de novo mais tarde.'), statusCode: 429 },
});

// Partes do capítulo: que versículos cada uma lê (o site pede a parte onde a leitura começa)
router.get('/audio/:book/:chapter/plan', handle(async (req, res) => {
  res.json({ success: true, data: tts.getChapterPlan(req.params.book, req.params.chapter) });
}));

// Áudio de uma parte do capítulo (MP3, ?part=0 por omissão).
// 503 com code TTS_OFF, TTS_LIMIT ou TTS_FAILED: o site avisa que a voz não está disponível.
router.get('/audio/:book/:chapter', audioLimiter, handle(async (req, res) => {
  const audio = await tts.getChapterAudio(req.params.book, req.params.chapter, { part: req.query.part ?? 0 });
  res.set({
    'Content-Type': audio.mimeType,
    'Content-Length': audio.data.length,
    'Cache-Control': 'private, max-age=86400',
    // A voz muda com o idioma: o navegador não reaproveita o áudio do outro
    Vary: 'X-Idioma',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(audio.data);
}));

module.exports = router;
