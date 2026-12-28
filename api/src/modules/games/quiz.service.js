// Quiz da Bíblia (área Jogos). Cinco níveis, do fácil ao ultra difícil; cada rodada tem 10 perguntas
// e quem acerta 8 libera o nível seguinte. Cada acerto vale o número do nível no placar (até 20 por dia).
// As respostas certas nunca saem do servidor antes da resposta do jovem, e o tempo conta aqui.
const { getPrismaClient } = require('../../config/database');
const { ValidationError, NotFoundError } = require('../../shared/errors/AppError');
const points = require('../points/points.service');
const { getChapter } = require('../bible/bible-text');
const { QUESTIONS } = require('./quiz-questions');
const ENGLISH = require('./quiz-questions.en');
const { tr, trKey, trData, currentLang } = require('../../shared/i18n');

const prisma = () => getPrismaClient();

const LEVELS = [
  { level: 1, name: trKey('Fácil'), seconds: 20, about: trKey('Histórias que todo mundo conhece') },
  { level: 2, name: trKey('Intermediário'), seconds: 18, about: trKey('Personagens e lugares') },
  { level: 3, name: trKey('Médio'), seconds: 15, about: trKey('Quem disse, em que livro, em que ordem') },
  { level: 4, name: trKey('Difícil'), seconds: 12, about: trKey('Detalhes, números e nomes') },
  { level: 5, name: trKey('Ultra difícil'), seconds: 10, about: trKey('Complete o versículo e ache a referência') },
];
const ROUND = 10;      // perguntas por rodada
const PASS = 8;        // acertos para liberar o próximo nível
const REVIEW = 3;      // perguntas erradas antes que voltam em cada rodada
const GRACE_MS = 2500; // a internet do celular pode atrasar a resposta
const BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));

/** Enunciado, opções (na mesma ordem) e nota no idioma do pedido; sem inglês, em português. */
const wordsOf = (q) => (currentLang() === 'en' && ENGLISH[q.id]) || q;

/* ─── Referências e versículos ───────────────────────────────── */
const REF = /^([1-3]?[A-Z]{2,3}) (\d+):(\d+)(?:-(\d+))?$/;
/** "JHN 3:16" ou "GEN 7:11-12" → { book, chapter, from, to, label, text } (null se não existir). */
const verseOf = (ref) => {
  const m = REF.exec(String(ref || ''));
  if (!m) return null;
  const chapter = getChapter(m[1], Number(m[2]));
  if (!chapter) return null;
  const from = Number(m[3]);
  const to = m[4] ? Number(m[4]) : from;
  const verses = chapter.verses.filter((v) => v.verse >= from && v.verse <= to);
  if (!verses.length || verses.length !== to - from + 1) return null;
  return {
    book: chapter.book.id, chapter: chapter.chapter, from, to,
    label: tr('{0} {1}:{2}{3}', chapter.book.name, chapter.chapter, from, to > from ? `-${to}` : ''),
    text: verses.map((v) => v.text).join(' '),
  };
};

/* ─── Sorteio inteligente ────────────────────────────────────── */
const shuffle = (list, rand = Math.random) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/**
 * As 10 perguntas da rodada: primeiro até 3 que a pessoa errou (para aprender), depois as que ela
 * nunca viu, depois as outras erradas e, por último, as que acertou há mais tempo.
 */
const pickQuestions = (bank, history, n = ROUND, rand = Math.random) => {
  const seen = new Map(history.map((h) => [h.questionId, h]));
  const wrong = shuffle(bank.filter((q) => seen.has(q.id) && !seen.get(q.id).lastOk), rand);
  const fresh = shuffle(bank.filter((q) => !seen.has(q.id)), rand);
  const known = bank
    .filter((q) => seen.get(q.id)?.lastOk)
    .sort((a, b) => new Date(seen.get(a.id).updatedAt) - new Date(seen.get(b.id).updatedAt));
  const chosen = [...wrong.slice(0, REVIEW), ...fresh, ...wrong.slice(REVIEW), ...known].slice(0, n);
  return shuffle(chosen, rand);
};

/* ─── Estado do jogador ──────────────────────────────────────── */
const pointsToday = async (userId, now) => {
  const sum = await prisma().pointEvent.aggregate({ where: { userId, action: 'quiz', day: points.dayOf(now) }, _sum: { points: true } });
  return sum?._sum?.points || 0;
};

/** O nível mais alto liberado: 1 + o maior nível em que a pessoa já passou (até 5). */
const unlockedLevel = async (userId) => {
  const best = await prisma().quizRound.findFirst({ where: { userId, passed: true }, orderBy: { level: 'desc' }, select: { level: true } });
  return Math.min(LEVELS.length, (best?.level || 0) + 1);
};

/** A tela inicial: os níveis (liberado, recorde, passou) e os pontos do quiz hoje. */
const status = async (user, { now = new Date() } = {}) => {
  const [unlocked, records, today] = await Promise.all([
    unlockedLevel(user.id),
    prisma().quizRound.groupBy({ by: ['level'], where: { userId: user.id, finishedAt: { not: null } }, _max: { correct: true } }),
    pointsToday(user.id, now),
  ]);
  const maxToday = points.RULES.quiz.maxPoints;
  return {
    levels: LEVELS.map((l) => ({
      ...l,
      name: trData(l.name),
      about: trData(l.about),
      unlocked: l.level <= unlocked,
      passed: l.level < unlocked || (records.find((r) => r.level === l.level)?._max?.correct || 0) >= PASS,
      best: records.find((r) => r.level === l.level)?._max?.correct ?? null,
      questions: QUESTIONS.filter((q) => q.level === l.level).length,
      pointsEach: l.level,
    })),
    unlocked,
    round: ROUND,
    pass: PASS,
    pointsToday: today,
    maxToday,
    scoring: Boolean(user.churchId),
  };
};

/* ─── A rodada ───────────────────────────────────────────────── */
const parse = (text, fallback) => { try { return JSON.parse(text); } catch { return fallback; } };

const loadRound = async (user, roundId) => {
  const round = await prisma().quizRound.findFirst({ where: { id: String(roundId || ''), userId: user.id } });
  if (!round) throw new NotFoundError(tr('Rodada não encontrada'));
  if (round.finishedAt) throw new ValidationError(tr('Esta rodada já terminou. Comece outra.'));
  return { ...round, items: parse(round.items, []), results: parse(round.results, []) };
};

/** A pergunta da vez como o celular vê: texto e opções embaralhadas, sem a resposta. */
const viewOf = (round, now) => {
  const item = round.items[round.current];
  const q = BY_ID.get(item?.id);
  if (!q) throw new ValidationError(tr('Pergunta não encontrada'));
  const level = LEVELS[round.level - 1];
  const words = wordsOf(q);
  const elapsed = round.servedAt ? now - new Date(round.servedAt) : 0;
  return {
    roundId: round.id,
    level: round.level,
    index: round.current,
    total: round.items.length,
    correct: round.correct,
    text: words.q,
    options: item.order.map((i) => words.options[i]),
    seconds: level.seconds,
    remainingMs: Math.max(0, level.seconds * 1000 - elapsed),
  };
};

/** Começa uma rodada no nível escolhido (só nos níveis liberados) e já mostra a 1ª pergunta. */
const start = async (user, rawLevel, { now = new Date(), rand = Math.random } = {}) => {
  const level = Number(rawLevel);
  if (!Number.isInteger(level) || level < 1 || level > LEVELS.length) throw new ValidationError(tr('Nível inválido'));
  if (level > await unlockedLevel(user.id)) throw new ValidationError(tr('Acerte {0} de {1} no nível anterior para liberar este', PASS, ROUND));
  const bank = QUESTIONS.filter((q) => q.level === level);
  const history = await prisma().quizAnswer.findMany({
    where: { userId: user.id, questionId: { in: bank.map((q) => q.id) } },
    select: { questionId: true, lastOk: true, updatedAt: true },
  });
  const items = pickQuestions(bank, history, ROUND, rand).map((q) => ({ id: q.id, order: shuffle([0, 1, 2, 3], rand) }));
  // Rodada deixada pela metade: fecha (os pontos que já ganhou ficam)
  await prisma().quizRound.updateMany({ where: { userId: user.id, finishedAt: null }, data: { finishedAt: now } });
  const round = await prisma().quizRound.create({
    data: { userId: user.id, level, items: JSON.stringify(items), servedAt: now },
  });
  return viewOf({ ...round, items }, now);
};

/** A pergunta da vez. O relógio começa na 1ª vez que ela aparece; pedir de novo não reinicia o tempo. */
const next = async (user, roundId, { now = new Date() } = {}) => {
  const round = await loadRound(user, roundId);
  if (!round.servedAt) {
    await prisma().quizRound.updateMany({ where: { id: round.id, current: round.current, servedAt: null }, data: { servedAt: now } });
    round.servedAt = now;
  }
  return viewOf(round, now);
};

/**
 * A resposta (choice = a posição da opção na tela; null quando o tempo acabou).
 * Devolve se acertou, qual era a certa, o versículo que prova e, na última, o resultado.
 */
const answer = async (user, roundId, rawChoice, { now = new Date() } = {}) => {
  const round = await loadRound(user, roundId);
  if (!round.servedAt) throw new ValidationError(tr('Abra a pergunta antes de responder'));
  const item = round.items[round.current];
  const q = BY_ID.get(item?.id);
  if (!q) throw new ValidationError(tr('Pergunta não encontrada'));
  const level = LEVELS[round.level - 1];
  const ms = now - new Date(round.servedAt);
  const timeout = ms > level.seconds * 1000 + GRACE_MS;
  const choice = Number.isInteger(rawChoice) && rawChoice >= 0 && rawChoice < item.order.length ? rawChoice : null;
  const ok = !timeout && choice !== null && item.order[choice] === q.answer;
  const index = round.current;
  const last = index + 1 >= round.items.length;
  const correct = round.correct + (ok ? 1 : 0);
  const results = [...round.results, { id: q.id, ok, timeout, ms }];

  // Só uma resposta por pergunta (dois toques ao mesmo tempo não contam duas vezes)
  const saved = await prisma().quizRound.updateMany({
    where: { id: round.id, current: index, finishedAt: null },
    data: {
      current: index + 1, servedAt: null, correct, results: JSON.stringify(results),
      ...(last ? { finishedAt: now, passed: correct >= PASS } : {}),
    },
  });
  if (!saved.count) throw new ValidationError(tr('Esta pergunta já foi respondida'));

  let gained = 0;
  if (ok) {
    const got = await points.award({ userId: user.id, action: 'quiz', refId: `quiz:${round.id}:${index}`, points: round.level, now });
    gained = got?.points || 0;
    if (gained) await prisma().quizRound.update({ where: { id: round.id }, data: { points: { increment: gained } } });
  }
  await prisma().quizAnswer.upsert({
    where: { userId_questionId: { userId: user.id, questionId: q.id } },
    create: { userId: user.id, questionId: q.id, right: ok ? 1 : 0, wrong: ok ? 0 : 1, lastOk: ok },
    update: { [ok ? 'right' : 'wrong']: { increment: 1 }, lastOk: ok },
  });

  const verse = verseOf(q.ref);
  const words = wordsOf(q);
  const result = {
    ok,
    timeout,
    chosen: choice,
    correctChoice: item.order.indexOf(q.answer),
    answer: words.options[q.answer],
    note: words.note || null,
    verse: verse ? { ref: verse.label, text: verse.text } : null,
    gained,
    index,
    total: round.items.length,
    correct,
    finished: last,
  };
  if (last) {
    const passed = correct >= PASS;
    const roundPoints = round.points + gained;
    result.summary = {
      level: round.level,
      levelName: trData(level.name),
      correct,
      total: round.items.length,
      passed,
      points: roundPoints,
      unlockedNext: passed && round.level < LEVELS.length ? { level: round.level + 1, name: trData(LEVELS[round.level].name) } : null,
      completedAll: passed && round.level === LEVELS.length,
      pointsToday: await pointsToday(user.id, now),
      maxToday: points.RULES.quiz.maxPoints,
    };
  }
  return result;
};

module.exports = { LEVELS, ROUND, PASS, GRACE_MS, status, start, next, answer, pickQuestions, verseOf, shuffle };
