// Plano de leitura do ano. Cada capítulo lido até o fim acende uma estrela, e cada livro vira um desenho no céu da
// pessoa. Dois ritmos: o Novo Testamento (1 capítulo por dia, de segunda a sexta: 52 semanas certas) ou a Bíblia toda
// (3 por dia, 4 de sexta a domingo: sobram duas semanas de folga). Cada um segue o seu, e os capítulos somam para a igreja.
// Não existe atraso: quem para continua do capítulo seguinte, sem cobrança, sem aviso e sem perder nada.
const { getPrismaClient } = require('../../config/database');
const { ValidationError, NotFoundError } = require('../../shared/errors/AppError');
const { requireChurch } = require('../../shared/utils/church.util');
const { tr } = require('../../shared/i18n');
const { BOOKS } = require('./books');
const points = require('../points/points.service');

const prisma = () => getPrismaClient();

// days: quantos capítulos em cada dia, de segunda a domingo. week: os capítulos que fecham a semana e dão o bônus
const PLANS = {
  nt: { days: [1, 1, 1, 1, 1, 0, 0], week: 5, action: 'plano_semana' },
  biblia: { days: [3, 3, 3, 3, 4, 4, 4], week: 24, action: 'plano_semana_biblia' },
};
const BONUS = Object.values(PLANS).map((p) => p.action);

const chaptersOf = (books) => books.flatMap((b) => Array.from({ length: b.chapters }, (_, i) => ({ book: b.id, chapter: i + 1 })));
const NEW = BOOKS.slice(39);
const isSong = (b) => b.id === 'PSA' || b.id === 'PRO';

/**
 * A Bíblia toda não vai de Gênesis a Apocalipse em linha reta (é em Levítico que muita gente para): Antigo Testamento,
 * Novo Testamento e Salmos com Provérbios andam lado a lado, cada um no seu passo, e os três acabam juntos.
 */
const wholeBible = () => {
  const tracks = [chaptersOf(BOOKS.slice(0, 39).filter((b) => !isSong(b))), chaptersOf(NEW), chaptersOf(BOOKS.filter(isSong))];
  const mixed = tracks
    .flatMap((list, track) => list.map((c, i) => ({ ...c, track, at: (i + 0.5) / list.length })))
    .sort((a, b) => a.at - b.at);
  // Dentro de cada dia, os capítulos do mesmo livro ficam seguidos
  const order = [];
  for (let d = 0, i = 0; i < mixed.length; d += 1) {
    const size = PLANS.biblia.days[d % 7];
    order.push(...mixed.slice(i, i + size).sort((a, b) => a.track - b.track || a.at - b.at));
    i += size;
  }
  return order.map(({ book, chapter }) => ({ book, chapter }));
};
const ORDER = { nt: chaptersOf(NEW), biblia: wholeBible() };
const keyOf = (c) => `${c.book}:${c.chapter}`;
const INSIDE = Object.fromEntries(Object.entries(ORDER).map(([kind, list]) => [kind, new Set(list.map(keyOf))]));

const yearOf = (day) => Number(day.slice(0, 4));
// De segunda (0) a domingo (6)
const weekday = (day) => (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
/** A segunda-feira da semana de um dia. */
const mondayOf = (day) => new Date(Date.parse(`${day}T12:00:00Z`) - weekday(day) * 86400000).toISOString().slice(0, 10);

/** Onde a pessoa está no plano. readings: os capítulos que ela leu neste ano, do primeiro para o último. */
const progressOf = (kind, readings, today) => {
  const { days, week } = PLANS[kind];
  const mine = readings.filter((r) => INSIDE[kind].has(keyOf(r)));
  const read = new Set(mine.map(keyOf));
  const left = ORDER[kind].filter((c) => !read.has(keyOf(c)));
  const readToday = mine.filter((r) => r.day === today);
  const goal = days[weekday(today)];
  const monday = mondayOf(today);
  return {
    total: ORDER[kind].length,
    count: mine.length,
    next: left[0] || null,
    today: {
      goal,
      done: readToday.length,
      // A leitura de hoje: o que já foi lido hoje e o que ainda falta para completar o dia
      list: [
        ...readToday.map(({ book, chapter }) => ({ book, chapter, read: true })),
        ...left.slice(0, Math.max(0, goal - readToday.length)).map((c) => ({ ...c, read: false })),
      ],
    },
    week: { goal: week, done: mine.filter((r) => r.day >= monday && r.day <= today).length, bonus: points.RULES[PLANS[kind].action].points },
  };
};

const readingsOf = (userId, year) => prisma().bibleReading.findMany({
  where: { userId, year }, select: { book: true, chapter: true, day: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
});
const planOf = (userId, year) => prisma().biblePlan.findUnique({ where: { userId_year: { userId, year } } });

/** { MAT: [1, 2, 3], … }: os capítulos lidos no ano, de qualquer livro. */
const byBook = (readings) => {
  const out = {};
  for (const { book, chapter } of readings) (out[book] = out[book] || []).push(chapter);
  for (const list of Object.values(out)) list.sort((a, b) => a - b);
  return out;
};

/** Os capítulos que cada igreja já leu no ano (as que pontuam juntas somam juntas, como no placar). */
const churchesOf = async (churchId, year) => {
  const [congregations, rows] = await Promise.all([
    prisma().congregation.findMany({ where: { churchId }, select: { id: true, name: true, scoreWithId: true }, orderBy: { name: 'asc' } }),
    prisma().bibleReading.groupBy({ by: ['userId'], where: { churchId, year }, _count: { _all: true } }),
  ]);
  const people = await prisma().user.findMany({ where: { id: { in: rows.map((r) => r.userId) } }, select: { id: true, congregationId: true } });
  const home = Object.fromEntries(people.map((p) => [p.id, p.congregationId]));
  return points.teamsOf(congregations).teams.map((team) => ({
    id: team.id, name: team.name, chapters: rows.filter((r) => team.ids.includes(home[r.userId])).reduce((n, r) => n + r._count._all, 0),
  }));
};

/** Quem lê com a pessoa: quantos, e os últimos que entraram. Nunca quanto cada um leu, nem quem parou. */
const readersOf = async (churchId, year, me) => {
  const where = { churchId, year, kind: { not: null }, userId: { not: me }, user: { status: 'active' } };
  const [total, rows] = await Promise.all([
    prisma().biblePlan.count({ where }),
    prisma().biblePlan.findMany({ where, orderBy: { createdAt: 'desc' }, take: 5, select: { user: { select: { id: true, name: true, profileImage: true } } } }),
  ]);
  return { total, people: rows.map((r) => r.user) };
};

/** A aba "Plano": o plano da pessoa (kind null para quem ainda não escolheu) e a leitura das igrejas. */
const mine = async (user, now = new Date()) => {
  const churchId = requireChurch(user);
  const today = points.dayOf(now);
  const year = yearOf(today);
  const [plan, readings, churches, readers] = await Promise.all([planOf(user.id, year), readingsOf(user.id, year), churchesOf(churchId, year), readersOf(churchId, year, user.id)]);
  const kind = plan?.kind || null;
  // left: já esteve num plano neste ano e saiu (o convite não volta a aparecer)
  return { year, kind, left: !!plan && !kind, read: byBook(readings), churches, readers, ...(kind ? progressOf(kind, readings, today) : {}) };
};

/** O próximo capítulo do plano (null sem plano, ou com tudo lido): é o que o botão "Bíblia" do topo do feed abre. */
const nextOf = async (user, now = new Date()) => {
  if (!user?.churchId) return null;
  const today = points.dayOf(now);
  const plan = await planOf(user.id, yearOf(today));
  return plan?.kind ? progressOf(plan.kind, await readingsOf(user.id, yearOf(today)), today).next : null;
};

// Quem leu antes de o plano existir não perde o que leu: os pontos da Bíblia deste ano dizem quais capítulos foram
const bringOldReadings = async (user, year) => {
  const [events, readings] = await Promise.all([
    prisma().pointEvent.findMany({ where: { userId: user.id, action: 'biblia', day: { gte: `${year}-01-01`, lte: `${year}-12-31` } }, select: { refId: true, day: true }, orderBy: { createdAt: 'asc' } }),
    readingsOf(user.id, year),
  ]);
  const known = new Set(readings.map(keyOf));
  const data = [];
  for (const { refId, day } of events) {
    const [book, number] = refId.split(':'); // "MAT:1:2027-01-01"
    const c = { book, chapter: Number(number) };
    if (!INSIDE.biblia.has(keyOf(c)) || known.has(keyOf(c))) continue;
    known.add(keyOf(c));
    data.push({ ...c, day, year, userId: user.id, churchId: user.churchId });
  }
  if (data.length) await prisma().bibleReading.createMany({ data });
};

/** Começar, trocar de plano ou sair (kind null). O que já foi lido fica sempre aceso. */
const choose = async (user, kind, now = new Date()) => {
  const churchId = requireChurch(user);
  if (kind !== null && !PLANS[kind]) throw new ValidationError(tr('Escolha um plano'));
  const year = yearOf(points.dayOf(now));
  const before = await planOf(user.id, year);
  if (!before && kind) await bringOldReadings(user, year);
  await prisma().biblePlan.upsert({
    where: { userId_year: { userId: user.id, year } },
    update: { kind, churchId },
    create: { kind, churchId, year, userId: user.id },
  });
  return mine(user, now);
};

/** O bônus da semana: uma vez por semana, seja qual for o plano. Devolve os pontos que entraram agora (0 se nenhum). */
const weekBonus = async (userId, kind, week, today) => {
  if (week.done < week.goal) return 0;
  const refId = `plano:${mondayOf(today)}`;
  if (await prisma().pointEvent.count({ where: { userId, refId, action: { in: BONUS } } })) return 0;
  return (await points.award({ userId, action: PLANS[kind].action, refId, day: today }))?.points || 0;
};

/**
 * A pessoa leu (ou ouviu) um capítulo até o fim. Guarda a leitura uma vez por ano e, se ele é do plano dela e ainda
 * não estava aceso, devolve a estrela nova: o desenho do livro, a semana e o que acabou agora. Senão, null.
 */
const record = async (user, { book, chapter, day = points.dayOf() }) => {
  if (!user?.churchId || user.role === 'guardian') return null;
  const year = yearOf(day);
  try {
    await prisma().bibleReading.create({ data: { book, chapter, day, year, userId: user.id, churchId: user.churchId } });
  } catch (error) {
    if (error?.code === 'P2002') return null; // já tinha lido este capítulo neste ano
    throw error;
  }
  const [plan, readings] = await Promise.all([planOf(user.id, year), readingsOf(user.id, year)]);
  const kind = plan?.kind;
  if (!kind || !INSIDE[kind].has(keyOf({ book, chapter }))) return null;
  const now = progressOf(kind, readings, day);
  const read = byBook(readings)[book];
  const bonus = await weekBonus(user.id, kind, now.week, day);

  // Acabou o Novo Testamento, ou a Bíblia toda: a medalha vai para o perfil
  const finished = now.count === now.total;
  const medals = {};
  if (!plan.bibleAt && readings.length === ORDER.biblia.length) medals.bibleAt = new Date();
  if (!plan.ntAt && readings.filter((r) => INSIDE.nt.has(keyOf(r))).length === ORDER.nt.length) medals.ntAt = new Date();
  if (Object.keys(medals).length) await prisma().biblePlan.update({ where: { id: plan.id }, data: medals });

  return {
    book, chapter, read,
    bookDone: read.length === BOOKS.find((b) => b.id === book).chapters,
    week: { ...now.week, bonusNow: bonus },
    todayDone: now.today.done >= now.today.goal,
    finished: finished ? kind : null,
    next: now.next,
  };
};

/** As medalhas de quem acabou um plano, no perfil (só para a mesma comunidade). Com a Bíblia toda, a do Novo Testamento já está dentro. */
const medalsOf = async (viewer, userId) => {
  const person = await prisma().user.findUnique({ where: { id: String(userId) }, select: { churchId: true } });
  if (!person || (viewer.role !== 'admin' && person.churchId !== viewer.churchId)) throw new NotFoundError(tr('Pessoa não encontrada'));
  const rows = await prisma().biblePlan.findMany({ where: { userId: String(userId), OR: [{ ntAt: { not: null } }, { bibleAt: { not: null } }] }, orderBy: { year: 'desc' } });
  return rows.map((r) => ({ year: r.year, kind: r.bibleAt ? 'biblia' : 'nt' }));
};

module.exports = { PLANS, ORDER, mondayOf, progressOf, mine, nextOf, choose, record, medalsOf };
