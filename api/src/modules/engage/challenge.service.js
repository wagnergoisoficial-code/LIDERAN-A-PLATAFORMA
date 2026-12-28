// Desafio do dia: sai às 6h e vale até as 21h (horário de Connecticut). Um por comunidade por dia.
// A liderança e o Vértice agendam; sem desafio agendado, vem um do banco. Vale 30 pontos (a maior
// pontuação do dia) e 7 dias seguidos dão bônus. Avisos no celular: às 7h para todos e às 18h para
// quem ainda não cumpriu.
// Tipos: livre (o jovem diz que fez e conta como foi), mensagem (manda mensagem pela Fourux para a
// pessoa sorteada, de preferência de outra igreja), oracao (cronômetro na Fourux), biblia (ler um capítulo).
const { getPrismaClient } = require('../../config/database');
const { ValidationError, NotFoundError, ForbiddenError } = require('../../shared/errors/AppError');
const { requireChurch, hasCargo } = require('../../shared/utils/church.util');
const { notifyUsers } = require('../../shared/utils/notifier');
const points = require('../points/points.service');
const { BANK } = require('./challenge-bank');
const { BANK: BANK_EN } = require('./challenge-bank.en');
const { currentLang, perLang, tr, trData, trKey } = require('../../shared/i18n');

const TIME_ZONE = 'America/New_York';
const OPENS = 6; // 6h
const CLOSES = 21; // 21h
const PUSH_AT = 7; // aviso no celular (não acorda ninguém às 6h)
const REMIND_AT = 18; // lembrete para quem ainda não cumpriu
const KINDS = ['livre', 'mensagem', 'oracao', 'biblia'];
const KIND_LABELS = { livre: trKey('Desafio'), mensagem: trKey('Mensagem pela Fourux'), oracao: trKey('Oração com cronômetro'), biblia: trKey('Leitura da Bíblia') };
const DAY_MS = 24 * 60 * 60 * 1000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_AHEAD_DAYS = 30;
const PERSON = { id: true, name: true, profileImage: true };

const prisma = () => getPrismaClient();

const dayNumber = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
};
const addDays = (day, n) => new Date((dayNumber(day) + n) * DAY_MS).toISOString().slice(0, 10);

/** Hora e minuto em Connecticut. */
const clockOf = (now = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const get = (t) => Number(parts.find((p) => p.type === t)?.value || 0);
  return { hour: get('hour'), minute: get('minute') };
};

/** O instante (UTC) de uma hora cheia de um dia de Connecticut (ex.: 21h de hoje), com o fuso certo (verão ou inverno). */
const atHour = (day, hour) => {
  const [y, m, d] = day.split('-').map(Number);
  let guess = Date.UTC(y, m - 1, d, hour + 5); // EST (UTC-5)
  const { hour: h } = clockOf(new Date(guess));
  if (h !== hour) guess -= (h - hour) * 3600 * 1000; // EDT (UTC-4)
  return new Date(guess);
};

/** Fechado antes das 6h, aberto até as 21h, encerrado depois. */
const phaseOf = (now = new Date()) => {
  const { hour } = clockOf(now);
  if (hour < OPENS) return 'cedo';
  if (hour >= CLOSES) return 'encerrado';
  return 'aberto';
};

/** Desafio do banco para um dia (sempre o mesmo para o mesmo dia). */
const fromBank = (day) => BANK[((dayNumber(day) % BANK.length) + BANK.length) % BANK.length];

/** Título e texto para quem lê: o desafio do banco fica gravado em português; o que alguém escreveu não se traduz. */
const shownText = (c) => {
  if (currentLang() === 'en' && !c.createdById) {
    const i = BANK.findIndex((item) => item.title === c.title && item.text === c.text);
    if (i >= 0) return BANK_EN[i];
  }
  return { title: c.title, text: c.text };
};
const kindLabel = (kind) => trData(KIND_LABELS[kind]) || tr('Desafio');

const churchOf = async (user) => {
  const church = await prisma().church.findUnique({ where: { id: requireChurch(user) }, select: { id: true, leaderID: true } });
  if (!church) throw new NotFoundError(tr('Comunidade não encontrada'));
  return church;
};

// Quem lança o desafio: a liderança e o Vértice
const managerChurch = async (user) => {
  const church = await churchOf(user);
  if (!hasCargo(user, church, 'vertice')) throw new ForbiddenError(tr('Só a liderança e o Vértice lançam o desafio do dia'));
  return church;
};

/** O desafio do dia da comunidade (cria o do banco se ainda não existir). */
const ensureChallenge = async (churchId, day) => {
  const where = { churchId_day: { churchId, day } };
  const found = await prisma().dailyChallenge.findUnique({ where });
  if (found) return found;
  const item = fromBank(day);
  try {
    return await prisma().dailyChallenge.create({
      data: { churchId, day, kind: item.kind, title: item.title, text: item.text || null, minutes: item.minutes || null },
    });
  } catch (error) {
    if (error?.code === 'P2002') return prisma().dailyChallenge.findUnique({ where });
    throw error;
  }
};

/** Mensagem: sorteia alguém da comunidade, de preferência de outra igreja (sempre a mesma pessoa no mesmo dia). */
const drawTarget = async (user, day) => {
  const rows = await prisma().user.findMany({
    where: { churchId: user.churchId, status: 'active', role: { in: ['member', 'leader'] }, id: { not: user.id } },
    select: { id: true, congregationId: true },
    orderBy: { id: 'asc' },
  });
  if (!rows.length) return null;
  const other = user.congregationId ? rows.filter((r) => r.congregationId && r.congregationId !== user.congregationId) : [];
  const pool = other.length ? other : rows;
  const seed = [...`${user.id}:${day}`].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return pool[seed % pool.length].id;
};

const entryOf = async (challenge, user) => {
  const where = { challengeId_userId: { challengeId: challenge.id, userId: user.id } };
  const found = await prisma().dailyChallengeEntry.findUnique({ where });
  if (found) return found;
  const targetId = challenge.kind === 'mensagem' ? await drawTarget(user, challenge.day) : null;
  try {
    return await prisma().dailyChallengeEntry.create({
      data: { challengeId: challenge.id, userId: user.id, targetId, congregationId: user.congregationId || null },
    });
  } catch (error) {
    if (error?.code === 'P2002') return prisma().dailyChallengeEntry.findUnique({ where });
    throw error;
  }
};

/** Quantos dias seguidos a pessoa cumpriu o desafio, até o dia dado. */
const streakOf = async (userId, day) => {
  const done = await prisma().dailyChallengeEntry.findMany({
    where: { userId, doneAt: { not: null }, challenge: { day: { gte: addDays(day, -60), lte: day } } },
    select: { challenge: { select: { day: true } } },
  });
  const days = new Set(done.map((e) => e.challenge.day));
  let n = 0;
  for (let d = day; days.has(d); d = addDays(d, -1)) n += 1;
  return n;
};

const canTake = (user) => !!user?.churchId && ['member', 'leader'].includes(user.role) && (!user.status || user.status === 'active');

/** O desafio de hoje para o jovem: o que fazer, até quando, e se já cumpriu. */
const today = async (user, now = new Date()) => {
  if (!user?.churchId) return null;
  const day = points.dayOf(now);
  const phase = phaseOf(now);
  const base = { day, phase, opensAt: atHour(day, OPENS), closesAt: atHour(day, CLOSES), points: points.RULES.desafio.points, triedPoints: points.RULES.desafio_tentei.points };
  if (phase === 'cedo') return base;
  const challenge = await ensureChallenge(user.churchId, day);
  const entry = canTake(user) ? await entryOf(challenge, user) : null;
  const [target, doneCount, triedCount, streak] = await Promise.all([
    entry?.targetId ? prisma().user.findUnique({ where: { id: entry.targetId }, select: { ...PERSON, congregation: { select: { name: true } } } }) : null,
    prisma().dailyChallengeEntry.count({ where: { challengeId: challenge.id, doneAt: { not: null }, tried: { not: true } } }),
    prisma().dailyChallengeEntry.count({ where: { challengeId: challenge.id, doneAt: { not: null }, tried: true } }),
    entry ? streakOf(user.id, day) : 0,
  ]);
  return {
    ...base,
    id: challenge.id,
    kind: challenge.kind,
    kindLabel: kindLabel(challenge.kind),
    ...shownText(challenge),
    minutes: challenge.minutes,
    canTake: !!entry,
    done: !!entry?.doneAt,
    tried: !!entry?.tried,
    canTry: challenge.kind === 'livre',
    doneAt: entry?.doneAt || null,
    note: entry?.note || null,
    startedAt: entry?.startedAt || null,
    target: target ? { id: target.id, name: target.name, profileImage: target.profileImage, congregation: target.congregation?.name || null } : null,
    doneCount,
    triedCount,
    streak,
  };
};

const openEntry = async (user, now) => {
  if (!canTake(user)) throw new ForbiddenError(tr('O desafio do dia é para os jovens da comunidade'));
  const phase = phaseOf(now);
  if (phase === 'cedo') throw new ValidationError(tr('O desafio de hoje sai às 6h'));
  if (phase === 'encerrado') throw new ValidationError(tr('O desafio de hoje já terminou (vale até as 21h). Amanhã às 6h tem outro!'));
  const challenge = await ensureChallenge(user.churchId, points.dayOf(now));
  const entry = await entryOf(challenge, user);
  return { challenge, entry };
};

/** Oração: começa o cronômetro (se sair e voltar, continua de onde estava). */
const start = async (user, now = new Date()) => {
  const { challenge, entry } = await openEntry(user, now);
  if (challenge.kind !== 'oracao') throw new ValidationError(tr('Este desafio não tem cronômetro'));
  if (!entry.startedAt && !entry.doneAt) {
    await prisma().dailyChallengeEntry.update({ where: { id: entry.id }, data: { startedAt: now } });
  }
  return today(user, now);
};

const cleanNote = (value, required) => {
  const text = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (required && text.length < 5) throw new ValidationError(tr('Conte em poucas palavras como foi (pelo menos 5 letras)'));
  if (text.length > 300) throw new ValidationError(tr('Como foi: no máximo 300 letras'));
  return text || null;
};

/** Cumpri: confere o que dá para conferir e dá os pontos (uma vez por dia).
 *  tried: "Tentei, mas não consegui" (só no desafio livre, que a Fourux não confere): vale menos pontos,
 *  para a sinceridade também contar e ninguém precisar marcar "Cumpri" sem ter cumprido. */
const complete = async (user, { note, tried } = {}, now = new Date()) => {
  const { challenge, entry } = await openEntry(user, now);
  if (entry.doneAt) return today(user, now);
  const honest = tried === true;
  if (honest && challenge.kind !== 'livre') throw new ValidationError(tr('Este desafio a Fourux confere sozinha: ele vale quando você cumprir'));
  const day = challenge.day;
  const since = atHour(day, OPENS);

  if (challenge.kind === 'mensagem') {
    if (!entry.targetId) throw new ValidationError(tr('Ainda não tem ninguém para sortear na comunidade'));
    const sent = await prisma().directMessage.findFirst({
      where: { senderId: user.id, createdAt: { gte: since }, conversation: { participants: { some: { userId: entry.targetId } } } },
      select: { id: true },
    });
    if (!sent) throw new ValidationError(tr('Ainda não encontrei a sua mensagem para essa pessoa. Mande pela Fourux e toque de novo.'));
  } else if (challenge.kind === 'oracao') {
    const need = (challenge.minutes || 10) * 60 * 1000;
    if (!entry.startedAt) throw new ValidationError(tr('Toque em "Começar a orar" primeiro'));
    const left = need - (now.getTime() - new Date(entry.startedAt).getTime());
    if (left > 5000) throw new ValidationError(tr('Faltam {0} minuto(s) de oração', Math.ceil(left / 60000)));
  } else if (challenge.kind === 'biblia') {
    const read = await prisma().pointEvent.count({ where: { userId: user.id, action: 'biblia', day } });
    if (!read) throw new ValidationError(tr('Leia um capítulo da Bíblia até o fim primeiro (a Fourux marca sozinha)'));
  }
  const text = cleanNote(note, challenge.kind === 'livre');

  const { count } = await prisma().dailyChallengeEntry.updateMany({ where: { id: entry.id, doneAt: null }, data: { doneAt: now, note: text, tried: honest } });
  let gained = 0;
  if (count) {
    gained += (await points.award({ userId: user.id, action: honest ? 'desafio_tentei' : 'desafio', refId: challenge.id, day, now }))?.points || 0;
    const streak = await streakOf(user.id, day);
    if (streak > 0 && streak % 7 === 0) {
      gained += (await points.award({ userId: user.id, action: 'desafio_7', refId: `${user.id}:${day}`, day, now }))?.points || 0;
    }
  }
  return { ...(await today(user, now)), gained };
};

/* ─── Liderança e Vértice: agendar e ver quem cumpriu ─────────── */

const cleanText = (value, { min, max, label, optional = false }) => {
  const text = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (optional && !text) return null;
  if (text.length < min) throw new ValidationError(tr('{0}: escreva pelo menos {1} letras', label, min));
  if (text.length > max) throw new ValidationError(tr('{0}: no máximo {1} letras', label, max));
  return text;
};

const formatManaged = (c) => ({
  id: c.id, day: c.day, kind: c.kind, kindLabel: kindLabel(c.kind), ...shownText(c), minutes: c.minutes,
  isAuto: !c.createdById, done: c._count?.entries ?? 0,
});

/** Os desafios de hoje em diante e quem já cumpriu o de hoje (com o "como foi"). */
const scheduled = async (user, now = new Date()) => {
  const church = await managerChurch(user);
  const day = points.dayOf(now);
  const current = await ensureChallenge(church.id, day);
  const list = await prisma().dailyChallenge.findMany({
    where: { churchId: church.id, day: { gte: day }, OR: [{ day }, { createdById: { not: null } }] },
    include: { _count: { select: { entries: { where: { doneAt: { not: null } } } } } },
    orderBy: { day: 'asc' },
    take: MAX_AHEAD_DAYS + 1,
  });
  const doneToday = await prisma().dailyChallengeEntry.findMany({
    where: { challengeId: current.id, doneAt: { not: null } },
    select: { doneAt: true, note: true, tried: true, user: { select: { ...PERSON, congregation: { select: { name: true } } } } },
    orderBy: { doneAt: 'asc' },
    take: 300,
  });
  return {
    today: day,
    kinds: KINDS.map((k) => ({ value: k, label: kindLabel(k) })),
    challenges: list.map(formatManaged),
    doneToday: doneToday.filter((e) => e.user).map((e) => ({
      id: e.user.id, name: e.user.name, profileImage: e.user.profileImage, congregation: e.user.congregation?.name || null, doneAt: e.doneAt, note: e.note, tried: !!e.tried,
    })),
  };
};

const schedule = async (user, dto = {}, now = new Date()) => {
  const church = await managerChurch(user);
  const todayDay = points.dayOf(now);
  const day = dto.day || todayDay;
  if (!DAY.test(day) || day < todayDay) throw new ValidationError(tr('Escolha hoje ou um dia que ainda vai chegar'));
  if (day > addDays(todayDay, MAX_AHEAD_DAYS)) throw new ValidationError(tr('Dá para agendar até {0} dias à frente', MAX_AHEAD_DAYS));
  const kind = KINDS.includes(dto.kind) ? dto.kind : 'livre';
  const title = cleanText(dto.title, { min: 5, max: 80, label: tr('Desafio') });
  const text = cleanText(dto.text, { min: 5, max: 300, label: tr('Explicação'), optional: true });
  let minutes = null;
  if (kind === 'oracao') {
    minutes = Number(dto.minutes);
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 60) throw new ValidationError(tr('Oração: de 5 a 60 minutos'));
  }
  const existing = await prisma().dailyChallenge.findUnique({
    where: { churchId_day: { churchId: church.id, day } },
    include: { _count: { select: { entries: { where: { doneAt: { not: null } } } } } },
  });
  if (existing?._count.entries) throw new ValidationError(tr('O desafio deste dia já foi cumprido por alguém. Escolha outro dia.'));
  const data = { kind, title, text, minutes, createdById: user.id };
  const include = { _count: { select: { entries: { where: { doneAt: { not: null } } } } } };
  if (existing) {
    // Trocou o tipo: o sorteio e o cronômetro de quem já abriu recomeçam
    await prisma().dailyChallengeEntry.deleteMany({ where: { challengeId: existing.id, doneAt: null } });
    return formatManaged(await prisma().dailyChallenge.update({ where: { id: existing.id }, data, include }));
  }
  return formatManaged(await prisma().dailyChallenge.create({ data: { ...data, churchId: church.id, day }, include }));
};

const remove = async (user, id) => {
  const church = await managerChurch(user);
  const found = await prisma().dailyChallenge.findUnique({ where: { id: String(id) }, include: { _count: { select: { entries: { where: { doneAt: { not: null } } } } } } });
  if (!found || found.churchId !== church.id) throw new NotFoundError(tr('Desafio não encontrado'));
  if (found._count.entries) throw new ValidationError(tr('Este desafio já foi cumprido por alguém e não pode ser apagado'));
  await prisma().dailyChallenge.delete({ where: { id: found.id } });
  return { removed: true };
};

/* ─── Avisos: 7h para todos, 18h para quem ainda não cumpriu ─── */

const members = (churchId) => prisma().user.findMany({
  where: { churchId, status: 'active', role: { in: ['member', 'leader'] } },
  select: { id: true },
});

const tick = async (now = new Date()) => {
  const { hour } = clockOf(now);
  if (hour < PUSH_AT || hour >= CLOSES) return 0;
  const day = points.dayOf(now);
  const churches = await prisma().church.findMany({ select: { id: true } });
  let sent = 0;
  for (const church of churches) {
    const people = await members(church.id);
    if (!people.length) continue;
    const challenge = await ensureChallenge(church.id, day);
    if (!challenge.pushedAt) {
      const { count } = await prisma().dailyChallenge.updateMany({ where: { id: challenge.id, pushedAt: null }, data: { pushedAt: now } });
      if (count) {
        await notifyUsers(people.map((p) => p.id), perLang(() => ({
          type: 'challenge', title: tr('🔥 Desafio do dia: {0}', shownText(challenge).title), body: tr('Vale {0} pontos para a sua igreja. Até as 21h!', points.RULES.desafio.points),
          linkType: 'post', push: true, tag: `desafio-${day}`,
        })));
        sent += 1;
      }
    }
    if (hour >= REMIND_AT && !challenge.remindedAt) {
      const claimed = await prisma().dailyChallenge.updateMany({ where: { id: challenge.id, remindedAt: null }, data: { remindedAt: now } });
      if (claimed.count) {
        const done = await prisma().dailyChallengeEntry.findMany({ where: { challengeId: challenge.id, doneAt: { not: null } }, select: { userId: true } });
        const doneIds = new Set(done.map((d) => d.userId));
        const missing = people.map((p) => p.id).filter((id) => !doneIds.has(id));
        if (missing.length) {
          await notifyUsers(missing, perLang(() => ({
            type: 'challenge', title: tr('⏰ Faltam 3 horas para o Desafio do dia'), body: tr('{0} · vale {1} pontos', shownText(challenge).title, points.RULES.desafio.points),
            linkType: 'post', push: true, tag: `desafio-${day}`,
          })));
        }
      }
    }
  }
  return sent;
};

let timer = null;
const startScheduler = () => {
  if (timer || process.env.NODE_ENV === 'test') return;
  const run = () => tick().catch((error) => console.error('Desafio do dia: falha nos avisos:', error.message));
  timer = setInterval(run, 5 * 60 * 1000);
  timer.unref?.();
  setTimeout(run, 60 * 1000).unref?.();
};

module.exports = {
  OPENS, CLOSES, KINDS, today, start, complete, scheduled, schedule, remove, tick, startScheduler,
  clockOf, atHour, phaseOf, fromBank, drawTarget, streakOf, ensureChallenge,
};
