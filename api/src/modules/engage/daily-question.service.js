// Pergunta do dia: uma por comunidade por dia (dia de Connecticut). O jovem responde com um toque e ganha pontos.
// Sem pergunta do Vértice ou da liderança para o dia, o servidor usa uma do banco (perguntas de Bíblia e do grupo).
// O resultado (e a resposta certa) só aparece depois de responder, para ninguém copiar.
const { getPrismaClient } = require('../../config/database');
const { ValidationError, NotFoundError, ForbiddenError } = require('../../shared/errors/AppError');
const { requireChurch, hasCargo } = require('../../shared/utils/church.util');
const { getChapter } = require('../bible/bible-text');
const { findBook, bookName } = require('../bible/books');
const points = require('../points/points.service');
const { BANK } = require('./question-bank');
const { BANK: BANK_EN } = require('./question-bank.en');
const { currentLang, tr } = require('../../shared/i18n');

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_AHEAD_DAYS = 30;

const prisma = () => getPrismaClient();

const dayNumber = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
};
const addDays = (day, n) => new Date((dayNumber(day) + n) * DAY_MS).toISOString().slice(0, 10);

/** Pergunta do banco para um dia (sempre a mesma para o mesmo dia). */
const fromBank = (day) => BANK[((dayNumber(day) % BANK.length) + BANK.length) % BANK.length];

const refCode = (ref) => (ref ? `${ref[0]} ${ref[1]}:${ref[2]}` : null);

// Um salmo só é "Psalm 23" em inglês (o livro é "Psalms")
const verseBook = (book) => (book.id === 'PSA' && currentLang() === 'en' ? 'Psalm' : bookName(book));

// "GEN 6:13" → { label: "Gênesis 6:13", text: "…" }
const verseOf = (code) => {
  const match = /^([1-3]?[A-Z]{2,3}) (\d+):(\d+)$/.exec(code || '');
  if (!match) return null;
  const book = findBook(match[1]);
  const chapter = getChapter(match[1], Number(match[2]));
  const verse = chapter?.verses.find((v) => v.verse === Number(match[3]));
  if (!book || !verse) return null;
  return { label: `${verseBook(book)} ${match[2]}:${match[3]}`, text: verse.text };
};

const parseOptions = (raw) => {
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.map(String) : [];
  } catch {
    return [];
  }
};

/** Pergunta e respostas para quem lê: a do banco fica gravada em português; a que alguém escreveu não se traduz. */
const shownText = (question) => {
  if (currentLang() === 'en' && !question.createdById) {
    const i = BANK.findIndex((item) => item.q === question.question && JSON.stringify(item.o) === question.options);
    if (i >= 0) return { question: BANK_EN[i].q, options: BANK_EN[i].o };
  }
  return { question: question.question, options: parseOptions(question.options) };
};

const churchOf = async (user) => {
  const church = await prisma().church.findUnique({ where: { id: requireChurch(user) }, select: { id: true, leaderID: true } });
  if (!church) throw new NotFoundError(tr('Comunidade não encontrada'));
  return church;
};

// Quem escreve as perguntas: o Vértice e a liderança
const managerChurch = async (user) => {
  const church = await churchOf(user);
  if (!hasCargo(user, church, 'vertice')) throw new ForbiddenError(tr('Só o Vértice e a liderança escrevem a pergunta do dia'));
  return church;
};

/** A pergunta de hoje da comunidade (cria a do banco se ainda não existir). */
const ensureQuestion = async (churchId, day) => {
  const where = { churchId_day: { churchId, day } };
  const found = await prisma().dailyQuestion.findUnique({ where });
  if (found) return found;
  const item = fromBank(day);
  try {
    return await prisma().dailyQuestion.create({
      data: {
        churchId, day, question: item.q, options: JSON.stringify(item.o),
        answerIndex: Number.isInteger(item.a) ? item.a : null, reference: refCode(item.ref),
      },
    });
  } catch (error) {
    // Duas pessoas abriram ao mesmo tempo: fica a que entrou primeiro
    if (error?.code === 'P2002') return prisma().dailyQuestion.findUnique({ where });
    throw error;
  }
};

const congregationsOf = (churchId) =>
  prisma().congregation.findMany({ where: { churchId }, select: { id: true, name: true }, orderBy: { name: 'asc' } });

// Estado para o jovem: antes de responder, só a pergunta; depois, o resultado
const format = async (question, user) => {
  const { question: asked, options } = shownText(question);
  const answers = await prisma().dailyAnswer.findMany({
    where: { questionId: question.id },
    select: { userId: true, option: true, congregationId: true },
  });
  const mine = answers.find((a) => a.userId === user.id);
  const base = {
    id: question.id,
    day: question.day,
    question: asked,
    options,
    isQuiz: Number.isInteger(question.answerIndex),
    myAnswer: mine ? mine.option : null,
    total: answers.length,
  };
  if (!mine) return base;

  const counts = options.map((_, i) => answers.filter((a) => a.option === i).length);
  const congregations = await congregationsOf(question.churchId);
  const byCongregation = congregations
    .map((c) => ({ id: c.id, name: c.name, count: answers.filter((a) => a.congregationId === c.id).length }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return {
    ...base,
    counts,
    correctIndex: Number.isInteger(question.answerIndex) ? question.answerIndex : null,
    verse: verseOf(question.reference),
    byCongregation,
  };
};

const today = async (user, now = new Date()) => {
  if (!user?.churchId) return null;
  const question = await ensureQuestion(user.churchId, points.dayOf(now));
  return format(question, user);
};

const answer = async (user, option, now = new Date()) => {
  const churchId = requireChurch(user);
  const question = await ensureQuestion(churchId, points.dayOf(now));
  const index = Number(option);
  if (!Number.isInteger(index) || index < 0 || index >= parseOptions(question.options).length) {
    throw new ValidationError(tr('Escolha uma das respostas'));
  }
  let awarded = null;
  try {
    await prisma().dailyAnswer.create({
      data: { questionId: question.id, userId: user.id, option: index, congregationId: user.congregationId || null },
    });
    awarded = await points.award({ userId: user.id, action: 'pergunta', refId: question.id, now });
  } catch (error) {
    // Já tinha respondido: fica a primeira resposta
    if (error?.code !== 'P2002') throw error;
  }
  // Chama Viva: a pergunta é metade da missão do dia (nunca faz falhar a resposta)
  try {
    await require('../flame/flame.service').progress(user, now);
  } catch (error) {
    console.error('Chama Viva: não foi possível conferir a missão:', error.message);
  }
  return { ...(await format(question, user)), points: awarded?.points || 0 };
};

const cleanText = (value, { min, max, label }) => {
  const text = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (text.length < min) throw new ValidationError(tr('{0}: escreva pelo menos {1} letras', label, min));
  if (text.length > max) throw new ValidationError(tr('{0}: no máximo {1} letras', label, max));
  return text;
};

// Visão do Vértice: perguntas de hoje em diante, com quantos já responderam
const formatManaged = (q) => ({
  id: q.id,
  day: q.day,
  ...shownText(q),
  answerIndex: Number.isInteger(q.answerIndex) ? q.answerIndex : null,
  isAuto: !q.createdById,
  answers: q._count?.answers || 0,
});

const scheduled = async (user, now = new Date()) => {
  const church = await managerChurch(user);
  const day = points.dayOf(now);
  await ensureQuestion(church.id, day);
  const list = await prisma().dailyQuestion.findMany({
    where: { churchId: church.id, day: { gte: day }, OR: [{ day }, { createdById: { not: null } }] },
    include: { _count: { select: { answers: true } } },
    orderBy: { day: 'asc' },
    take: MAX_AHEAD_DAYS + 1,
  });
  return { today: day, questions: list.map(formatManaged) };
};

const schedule = async (user, dto = {}, now = new Date()) => {
  const church = await managerChurch(user);
  const todayDay = points.dayOf(now);
  const day = dto.day || todayDay;
  if (!DAY.test(day) || day < todayDay) throw new ValidationError(tr('Escolha hoje ou um dia que ainda vai chegar'));
  if (day > addDays(todayDay, MAX_AHEAD_DAYS)) throw new ValidationError(tr('Dá para agendar até {0} dias à frente', MAX_AHEAD_DAYS));

  const question = cleanText(dto.question, { min: 5, max: 160, label: tr('Pergunta') });
  const raw = Array.isArray(dto.options) ? dto.options : [];
  const options = raw.map((o) => (typeof o === 'string' ? o.trim().replace(/\s+/g, ' ') : '')).filter(Boolean);
  if (options.length < 2 || options.length > 4) throw new ValidationError(tr('Escreva de 2 a 4 respostas'));
  if (options.some((o) => o.length > 60)) throw new ValidationError(tr('Cada resposta: no máximo 60 letras'));
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) throw new ValidationError(tr('As respostas não podem ser iguais'));
  let answerIndex = null;
  if (dto.answerIndex !== undefined && dto.answerIndex !== null && dto.answerIndex !== '') {
    answerIndex = Number(dto.answerIndex);
    if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= options.length) throw new ValidationError(tr('Marque qual é a resposta certa'));
  }

  const existing = await prisma().dailyQuestion.findUnique({
    where: { churchId_day: { churchId: church.id, day } },
    include: { _count: { select: { answers: true } } },
  });
  if (existing?._count.answers) {
    throw new ValidationError(tr('A pergunta deste dia já tem respostas. Escolha outro dia.'));
  }
  const data = { question, options: JSON.stringify(options), answerIndex, reference: null, createdById: user.id };
  const saved = existing
    ? await prisma().dailyQuestion.update({ where: { id: existing.id }, data, include: { _count: { select: { answers: true } } } })
    : await prisma().dailyQuestion.create({ data: { ...data, churchId: church.id, day }, include: { _count: { select: { answers: true } } } });
  return formatManaged(saved);
};

const remove = async (user, id) => {
  const church = await managerChurch(user);
  const found = await prisma().dailyQuestion.findUnique({ where: { id }, include: { _count: { select: { answers: true } } } });
  if (!found || found.churchId !== church.id) throw new NotFoundError(tr('Pergunta não encontrada'));
  if (found._count.answers) throw new ValidationError(tr('Essa pergunta já tem respostas e não pode ser apagada'));
  await prisma().dailyQuestion.delete({ where: { id } });
};

module.exports = { today, answer, scheduled, schedule, remove, fromBank, verseOf, addDays };
