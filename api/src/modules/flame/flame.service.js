// Chama Viva: sequência de dias em dupla.
// - Dois jovens da mesma comunidade formam uma dupla (convite + aceite). Uma dupla ativa por pessoa.
// - Missão do dia (1 minuto): o versículo do dia (ler ou ouvir) + a pergunta do dia (a que já existe).
// - Os dois fizeram no mesmo dia: a chama sobe 1 (e pontos no campeonato). Um faltou: a folga da semana
//   cobre o primeiro dia; o segundo dia na mesma semana apaga a chama. O recorde da dupla fica guardado.
// - O dia é o da igreja (America/New_York, o mesmo do campeonato), nunca o do telemóvel.
// Os dias passados são fechados "na hora em que alguém olha" (evaluate), sempre com o mesmo resultado.
const fs = require('fs');
const path = require('path');
const { getPrismaClient } = require('../../config/database');
const { ValidationError, NotFoundError, ForbiddenError } = require('../../shared/errors/AppError');
const { requireChurch } = require('../../shared/utils/church.util');
const { notifyUser, notifyUsers } = require('../../shared/utils/notifier');
const points = require('../points/points.service');
const { BOOKS, ENGLISH_NAMES } = require('../bible/books');
const dailyQuestion = require('../engage/daily-question.service');
const conversationService = require('../conversations/conversation.service');
const { leftText, storedNudge } = require('./nudge-text');
const { currentLang, perLang, tr } = require('../../shared/i18n');

const TIME_ZONE = 'America/New_York';
const DAY_MS = 24 * 60 * 60 * 1000;
const NUDGES_PER_DAY = 3;
const AWAY_DAYS = 3;
const REMINDER_HOUR = 20;
// Marcos: selo no perfil dos dois e pontos extras
const MILESTONES = [7, 21, 40, 100];
const PERSON = { id: true, name: true, profileImage: true };

const prisma = () => getPrismaClient();
const { dayOf } = points;

/* ─── Datas (sempre AAAA-MM-DD do dia da igreja) ─────────────── */
const dayNumber = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
};
const addDays = (day, n) => new Date((dayNumber(day) + n) * DAY_MS).toISOString().slice(0, 10);
// A semana da folga vai de domingo a sábado
const weekOf = (day) => addDays(day, -new Date(dayNumber(day) * DAY_MS).getUTCDay());
const clockOf = (now) => {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(now);
  const get = (type) => Number(parts.find((p) => p.type === type)?.value || 0);
  return { hour: get('hour'), minute: get('minute') };
};
/** Horas inteiras até a meia-noite da igreja. */
const hoursLeft = (now = new Date()) => {
  const { hour, minute } = clockOf(now);
  return Math.max(0, Math.floor((24 * 60 - (hour * 60 + minute)) / 60));
};
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || tr('Seu amigo');

/* ─── Versículo do dia: um por dia da lista de versículos que a Fourux já sugere ao publicar ── */
const VERSE_FOLDERS = { pt: 'livre', en: 'bsb' };
const versesCache = {};
const versePool = (lang) => {
  if (!versesCache[lang]) {
    try {
      versesCache[lang] = JSON.parse(fs.readFileSync(path.resolve(__dirname, `../../../../public/bible-data/${VERSE_FOLDERS[lang]}/sugestoes.json`), 'utf8'));
    } catch {
      versesCache[lang] = [];
    }
  }
  return versesCache[lang];
};
// "Salmos 23:1" → "Psalm 23:1", para os dois idiomas lerem o mesmo versículo no mesmo dia
const englishReference = (reference) => {
  const [, name, place] = /^(.+) (\d+:.+)$/.exec(reference) || [];
  const book = BOOKS.find((b) => b.name === name);
  return book ? `${book.id === 'PSA' ? 'Psalm' : ENGLISH_NAMES[book.number - 1]} ${place}` : null;
};
const verseOfDay = (day) => {
  const pool = versePool('pt');
  if (!pool.length) return null;
  // O mesmo dia dá o mesmo versículo para todos (mistura simples do número do dia)
  let x = dayNumber(day) * 2654435761;
  x = (x ^ (x >>> 15)) >>> 0;
  let [reference, text] = pool[x % pool.length];
  if (currentLang() === 'en') {
    const english = versePool('en');
    const same = englishReference(reference);
    // Sem a mesma referência na lista em inglês: outro versículo dela, também igual para todos nesse dia
    const found = english.find(([ref]) => ref === same) || english[x % english.length];
    if (found) [reference, text] = found;
  }
  return { reference, text };
};

/* ─── Quem pode formar dupla ─────────────────────────────────── */
const eligible = (u, churchId) => !!u && u.churchId === churchId && u.status === 'active' && u.role !== 'guardian' && u.role !== 'admin';

const assertCanPair = (user) => {
  if (user.role === 'guardian' || user.role === 'admin') throw new ForbiddenError(tr('A Chama Viva é para os jovens da comunidade'));
};

const activePairOf = (userId) => prisma().flamePair.findFirst({
  where: { status: 'active', OR: [{ inviterId: userId }, { inviteeId: userId }] },
  include: { inviter: { select: PERSON }, invitee: { select: PERSON } },
});

// Quem encerrou uma dupla só forma outra no dia seguinte (salvo se o parceiro tinha sumido)
const inCooldown = async (userId, today) =>
  !!(await prisma().flamePair.findFirst({ where: { endedById: userId, cooldownDay: { gte: today } }, select: { id: true } }));

const partnerOf = (pair, userId) => (pair.inviterId === userId ? pair.invitee : pair.inviter);
const partnerIdOf = (pair, userId) => (pair.inviterId === userId ? pair.inviteeId : pair.inviterId);

/* ─── Fechar os dias que já passaram ─────────────────────────── */
const evaluate = async (pair, today) => {
  if (pair.status !== 'active' || pair.outDay || !pair.runStart) return pair;
  let day = pair.evaluatedUntil ? addDays(pair.evaluatedUntil, 1) : pair.runStart;
  if (day < pair.runStart) day = pair.runStart;
  if (day >= today) return pair;

  const ids = [pair.inviterId, pair.inviteeId];
  const missions = await prisma().flameMission.findMany({
    where: { userId: { in: ids }, day: { gte: day, lt: today }, doneAt: { not: null } },
    select: { userId: true, day: true },
  });
  const done = new Set(missions.map((m) => `${m.userId}|${m.day}`));
  const graceRows = await prisma().flameDay.findMany({ where: { pairId: pair.id, state: 'grace', day: { gte: weekOf(day) } }, select: { day: true } });
  const graceWeeks = new Set(graceRows.map((g) => weekOf(g.day)));

  let { count, record } = pair;
  let last = pair.evaluatedUntil;
  let outDay = null;
  let outCount = null;
  const rows = [];
  while (day < today) {
    const lit = ids.every((id) => done.has(`${id}|${day}`));
    let state;
    if (lit) {
      count += 1;
      state = 'lit';
    } else if (!graceWeeks.has(weekOf(day))) {
      graceWeeks.add(weekOf(day));
      state = 'grace';
    } else {
      state = 'out';
      outDay = day;
      outCount = count;
    }
    record = Math.max(record, count);
    rows.push({ day, state, count: state === 'out' ? 0 : count });
    last = day;
    if (state === 'out') { count = 0; break; }
    day = addDays(day, 1);
  }

  for (const row of rows) {
    await prisma().flameDay.upsert({
      where: { pairId_day: { pairId: pair.id, day: row.day } },
      create: { pairId: pair.id, ...row },
      update: { state: row.state, count: row.count },
    });
  }
  const data = { evaluatedUntil: last, count, record, ...(outDay && { outDay, outCount }) };
  await prisma().flamePair.update({ where: { id: pair.id }, data });
  return { ...pair, ...data };
};

const relightPair = async (pair, today) => {
  const data = { outDay: null, outCount: null, count: 0, runStart: today, evaluatedUntil: addDays(today, -1) };
  await prisma().flamePair.update({ where: { id: pair.id }, data });
  return { ...pair, ...data };
};

const doneSet = async (userIds, day) => {
  const rows = await prisma().flameMission.findMany({ where: { userId: { in: userIds }, day, doneAt: { not: null } }, select: { userId: true } });
  return new Set(rows.map((r) => r.userId));
};

// O parceiro não fez a missão nos últimos 3 dias (com a dupla já formada nesses dias): pode trocar na hora
const partnerAway = async (pair, partnerId, today) => {
  const accepted = pair.acceptedAt ? dayOf(new Date(pair.acceptedAt)) : pair.runStart;
  const first = addDays(today, -AWAY_DAYS);
  if (!accepted || accepted > first) return false;
  const any = await prisma().flameMission.findFirst({ where: { userId: partnerId, day: { gte: first, lt: today }, doneAt: { not: null } }, select: { id: true } });
  return !any;
};

/** A dupla como cada um a vê hoje. */
const formatPair = async (pair, userId, today, now) => {
  const partnerId = partnerIdOf(pair, userId);
  const done = await doneSet([userId, partnerId], today);
  const meDone = done.has(userId);
  const partnerDone = done.has(partnerId);
  const out = pair.outDay ? { day: pair.outDay, count: pair.outCount || 0 } : null;
  const litToday = !out && meDone && partnerDone;
  const count = out ? 0 : pair.count + (litToday ? 1 : 0);
  const graceUsed = !!(await prisma().flameDay.findFirst({ where: { pairId: pair.id, state: 'grace', day: { gte: weekOf(today), lte: today } }, select: { id: true } }));
  const days = await prisma().flameDay.findMany({ where: { pairId: pair.id, day: { gte: addDays(today, -41) } }, select: { day: true, state: true }, orderBy: { day: 'asc' } });
  const mine = await prisma().flameMission.findUnique({ where: { userId_day: { userId, day: today } } });
  const away = await partnerAway(pair, partnerId, today);
  const partner = partnerOf(pair, userId);
  return {
    id: pair.id,
    partner: { id: partner.id, name: partner.name, profileImage: partner.profileImage || null },
    count,
    record: Math.max(pair.record, count),
    litToday,
    meDone,
    partnerDone,
    out,
    graceLeft: !graceUsed,
    since: pair.runStart,
    days,
    today,
    hoursLeft: hoursLeft(now),
    nudgesLeft: Math.max(0, NUDGES_PER_DAY - (mine?.nudges || 0)),
    partnerAway: away,
    // Encerrar hoje: quem sai só forma outra amanhã (salvo parceiro sumido)
    endCooldown: !away,
  };
};

/* ─── Missão do dia ──────────────────────────────────────────── */
const questionAnswered = async (user, now) => {
  const q = await dailyQuestion.today(user, now);
  return !!q && q.myAnswer !== null && q.myAnswer !== undefined;
};

const missionOf = async (user, now) => {
  const day = dayOf(now);
  const row = await prisma().flameMission.findUnique({ where: { userId_day: { userId: user.id, day } } });
  const question = await questionAnswered(user, now);
  return { verse: !!row?.verseAt, question, done: !!row?.doneAt };
};

// O segundo da dupla terminou: chama +1, pontos para os dois, marcos e aviso para quem fez primeiro
const onDone = async (user, day, now) => {
  let pair = await activePairOf(user.id);
  if (!pair) return null;
  pair = await evaluate(pair, day);
  // Chama apagada: fazer a missão reacende (começa do 1)
  if (pair.outDay) pair = await relightPair(pair, day);
  const partnerId = partnerIdOf(pair, user.id);
  const done = await doneSet([partnerId], day);
  if (!done.has(partnerId)) return { pairId: pair.id, lit: false };

  const count = pair.count + 1;
  if (count > pair.record) await prisma().flamePair.update({ where: { id: pair.id }, data: { record: count } });
  const ids = [user.id, partnerId];
  for (const id of ids) await points.award({ userId: id, action: 'chama', refId: `${pair.id}:${day}`, now });
  if (MILESTONES.includes(count)) {
    for (const id of ids) await points.award({ userId: id, action: `chama_${count}`, refId: `${pair.id}:${pair.runStart}:${count}`, now });
  }
  await notifyUser(partnerId, perLang(() => ({
    type: 'flame',
    title: tr('🔥 A chama subiu para {0}!', count),
    body: tr('{0} também fez a missão. {1}', firstName(user.name), count === 1 ? tr('A chama de vocês acendeu.') : tr('São {0} dias seguidos.', count)),
    linkId: pair.id,
    linkType: 'flame',
    push: true,
  })));
  return { pairId: pair.id, lit: true, count };
};

/** Confere se a missão de hoje ficou completa (versículo + pergunta) e, se ficou, acende. */
const progress = async (user, now = new Date()) => {
  if (!user?.churchId) return null;
  const day = dayOf(now);
  const row = await prisma().flameMission.upsert({ where: { userId_day: { userId: user.id, day } }, create: { userId: user.id, day }, update: {} });
  if (row.doneAt) return { verse: true, question: true, done: true };
  const question = await questionAnswered(user, now);
  if (!row.verseAt || !question) return { verse: !!row.verseAt, question, done: false };
  // Só uma vez, mesmo com dois toques ao mesmo tempo
  const { count } = await prisma().flameMission.updateMany({ where: { id: row.id, doneAt: null }, data: { doneAt: now } });
  const result = count ? await onDone(user, day, now) : null;
  return { verse: true, question: true, done: true, ...(result?.lit && { lit: true, count: result.count }) };
};

const readVerse = async (user, now = new Date()) => {
  requireChurch(user);
  const day = dayOf(now);
  await prisma().flameMission.upsert({
    where: { userId_day: { userId: user.id, day } },
    create: { userId: user.id, day, verseAt: now },
    update: {},
  });
  await prisma().flameMission.updateMany({ where: { userId: user.id, day, verseAt: null }, data: { verseAt: now } });
  return progress(user, now);
};

/* ─── O estado do jovem ──────────────────────────────────────── */
const state = async (user, now = new Date()) => {
  const churchId = requireChurch(user);
  const today = dayOf(now);
  let pair = await activePairOf(user.id);
  if (pair) pair = await evaluate(pair, today);
  const [invites, sent, cooldown, mission] = await Promise.all([
    prisma().flamePair.findMany({ where: { churchId, status: 'pending', inviteeId: user.id }, include: { inviter: { select: PERSON } }, orderBy: { createdAt: 'desc' } }),
    prisma().flamePair.findFirst({ where: { churchId, status: 'pending', inviterId: user.id }, include: { invitee: { select: PERSON } } }),
    inCooldown(user.id, today),
    missionOf(user, now),
  ]);
  return {
    today,
    verse: verseOfDay(today),
    mission,
    pair: pair ? await formatPair(pair, user.id, today, now) : null,
    invites: pair ? [] : invites.map((i) => ({ id: i.id, from: i.inviter })),
    sent: !pair && sent ? { id: sent.id, to: sent.invitee } : null,
    cooldown,
  };
};

/* ─── Convites ───────────────────────────────────────────────── */
const invite = async (user, toUserId, now = new Date()) => {
  const churchId = requireChurch(user);
  assertCanPair(user);
  const today = dayOf(now);
  if (!toUserId || toUserId === user.id) throw new ValidationError(tr('Escolha um amigo da sua comunidade'));
  const other = await prisma().user.findUnique({ where: { id: String(toUserId) }, select: { ...PERSON, churchId: true, status: true, role: true } });
  // Só gente da mesma comunidade: de fora nem aparece
  if (!other || other.churchId !== churchId) throw new NotFoundError(tr('Só dá para formar dupla com alguém da sua comunidade'));
  if (!eligible(other, churchId)) throw new ValidationError(tr('{0} não pode formar dupla agora', firstName(other.name)));
  await conversationService.assertNotBlocked(user.id, other.id);
  if (await inCooldown(user.id, today)) throw new ValidationError(tr('Você encerrou uma dupla hoje. Amanhã já pode formar outra.'));
  if (await activePairOf(user.id)) throw new ValidationError(tr('Você já tem uma dupla. Encerre a atual para formar outra.'));
  if (await activePairOf(other.id)) throw new ValidationError(tr('{0} já está numa dupla', firstName(other.name)));
  const theirs = await prisma().flamePair.findFirst({ where: { status: 'pending', inviterId: other.id, inviteeId: user.id } });
  if (theirs) throw new ValidationError(tr('{0} já te convidou. É só aceitar.', firstName(other.name)));

  // Um convite enviado de cada vez: o anterior é trocado por este
  await prisma().flamePair.updateMany({ where: { status: 'pending', inviterId: user.id }, data: { status: 'canceled' } });
  const pair = await prisma().flamePair.create({ data: { churchId, status: 'pending', inviterId: user.id, inviteeId: other.id } });
  await notifyUser(other.id, perLang(() => ({
    type: 'flame',
    title: tr('🔥 {0} te chamou para a Chama Viva', user.name),
    body: tr('Aceite para acender a chama de vocês.'),
    linkId: pair.id,
    linkType: 'flame',
    push: true,
  })));
  return { id: pair.id };
};

const pendingFor = async (pairId, field, user) => {
  const pair = await prisma().flamePair.findUnique({ where: { id: String(pairId || '') }, include: { inviter: { select: PERSON }, invitee: { select: PERSON } } });
  if (!pair || pair[field] !== user.id || pair.status !== 'pending') throw new NotFoundError(tr('Convite não encontrado'));
  return pair;
};

const accept = async (user, pairId, now = new Date()) => {
  assertCanPair(user);
  const today = dayOf(now);
  const pair = await pendingFor(pairId, 'inviteeId', user);
  if (await inCooldown(user.id, today)) throw new ValidationError(tr('Você encerrou uma dupla hoje. Amanhã já pode aceitar.'));
  if (await activePairOf(user.id)) throw new ValidationError(tr('Você já tem uma dupla. Encerre a atual para aceitar.'));
  if (await activePairOf(pair.inviterId)) {
    await prisma().flamePair.update({ where: { id: pair.id }, data: { status: 'canceled' } });
    throw new ValidationError(tr('{0} já formou outra dupla', firstName(pair.inviter.name)));
  }
  await prisma().flamePair.update({
    where: { id: pair.id },
    data: { status: 'active', runStart: today, evaluatedUntil: addDays(today, -1), acceptedAt: now, count: 0 },
  });
  // Os outros convites dos dois deixam de valer
  await prisma().flamePair.updateMany({
    where: { status: 'pending', id: { not: pair.id }, OR: [{ inviterId: { in: [user.id, pair.inviterId] } }, { inviteeId: { in: [user.id, pair.inviterId] } }] },
    data: { status: 'canceled' },
  });
  await notifyUser(pair.inviterId, perLang(() => ({
    type: 'flame',
    title: tr('🔥 {0} aceitou! A chama de vocês começa hoje', user.name),
    body: tr('Façam os dois a missão de hoje (1 minuto) para acender.'),
    linkId: pair.id,
    linkType: 'flame',
    push: true,
  })));
  return { id: pair.id };
};

const decline = async (user, pairId) => {
  const pair = await pendingFor(pairId, 'inviteeId', user);
  await prisma().flamePair.update({ where: { id: pair.id }, data: { status: 'declined' } });
  await notifyUser(pair.inviterId, perLang(() => ({
    type: 'flame',
    title: tr('Chama Viva'),
    body: tr('O convite para {0} não foi aceito desta vez. Chame outro amigo.', firstName(user.name)),
    linkId: pair.id,
    linkType: 'flame',
  })));
};

const cancel = async (user, pairId) => {
  const pair = await pendingFor(pairId, 'inviterId', user);
  await prisma().flamePair.update({ where: { id: pair.id }, data: { status: 'canceled' } });
};

const memberPair = async (user, pairId) => {
  const pair = await activePairOf(user.id);
  if (!pair || (pairId && pair.id !== pairId)) throw new NotFoundError(tr('Dupla não encontrada'));
  return pair;
};

/** Encerrar: qualquer um, a qualquer hora, sem motivo. O recorde fica; quem saiu forma outra amanhã. */
const end = async (user, pairId, now = new Date()) => {
  const today = dayOf(now);
  let pair = await memberPair(user, pairId);
  pair = await evaluate(pair, today);
  const partnerId = partnerIdOf(pair, user.id);
  const done = await doneSet([user.id, partnerId], today);
  const todayCount = !pair.outDay && done.has(user.id) && done.has(partnerId) ? pair.count + 1 : pair.count;
  const away = await partnerAway(pair, partnerId, today);
  await prisma().flamePair.update({
    where: { id: pair.id },
    data: { status: 'ended', endedById: user.id, endedAt: now, cooldownDay: away ? null : today, record: Math.max(pair.record, todayCount) },
  });
  await notifyUser(partnerId, perLang(() => ({ type: 'flame', title: tr('A dupla foi encerrada'), body: tr('Você já pode formar outra dupla na Chama Viva.'), linkId: pair.id, linkType: 'flame' })));
  return { record: Math.max(pair.record, todayCount), cooldown: !away };
};

const relight = async (user, pairId, now = new Date()) => {
  const today = dayOf(now);
  let pair = await memberPair(user, pairId);
  pair = await evaluate(pair, today);
  if (!pair.outDay) return { relit: false };
  await relightPair(pair, today);
  return { relit: true };
};

/** "Chamar": quem já fez avisa quem falta, no PV e no celular. */
const nudge = async (user, pairId, now = new Date()) => {
  const today = dayOf(now);
  const pair = await memberPair(user, pairId);
  const partnerId = partnerIdOf(pair, user.id);
  const done = await doneSet([user.id, partnerId], today);
  if (!done.has(user.id)) throw new ValidationError(tr('Faça a sua missão primeiro'));
  if (done.has(partnerId)) throw new ValidationError(tr('Vocês dois já fizeram hoje 🔥'));
  const mine = await prisma().flameMission.findUnique({ where: { userId_day: { userId: user.id, day: today } } });
  if ((mine?.nudges || 0) >= NUDGES_PER_DAY) throw new ValidationError(tr('Você já chamou 3 vezes hoje'));
  await prisma().flameMission.update({ where: { id: mine.id }, data: { nudges: { increment: 1 } } });

  const hours = hoursLeft(now);
  const conversation = await conversationService.start(user, partnerId);
  await conversationService.send(user, conversation.id, storedNudge(hours), { kind: 'chama' }, { push: false });
  await notifyUser(partnerId, perLang(() => ({
    type: 'flame',
    title: tr('Salva a chama! 🔥 {0}', leftText(hours)),
    body: tr('{0} já fez a missão de hoje. Só falta você.', firstName(user.name)),
    linkId: pair.id,
    linkType: 'flame',
    push: true,
  })));
  return { nudgesLeft: NUDGES_PER_DAY - (mine.nudges + 1), conversationId: conversation.id };
};

/* ─── Listas ─────────────────────────────────────────────────── */
/** Os jovens da comunidade para convidar (quem já tem dupla aparece, mas não dá para chamar). */
const candidates = async (user) => {
  const churchId = requireChurch(user);
  const [members, pairs, mine] = await Promise.all([
    prisma().user.findMany({ where: { churchId, status: 'active', role: { notIn: ['guardian', 'admin'] }, id: { not: user.id } }, select: PERSON, orderBy: { name: 'asc' } }),
    prisma().flamePair.findMany({ where: { churchId, status: 'active' }, select: { inviterId: true, inviteeId: true } }),
    prisma().flamePair.findFirst({ where: { status: 'pending', inviterId: user.id }, select: { inviteeId: true } }),
  ]);
  const paired = new Set(pairs.flatMap((p) => [p.inviterId, p.inviteeId]));
  return members.map((m) => ({
    ...m,
    available: !paired.has(m.id),
    note: paired.has(m.id) ? tr('Já tem dupla') : mine?.inviteeId === m.id ? tr('Convite enviado') : null,
  }));
};

/** As duplas com a maior chama da comunidade. */
const ranking = async (user, now = new Date()) => {
  const churchId = requireChurch(user);
  const today = dayOf(now);
  const pairs = await prisma().flamePair.findMany({
    where: { churchId, status: 'active' },
    include: { inviter: { select: PERSON }, invitee: { select: PERSON } },
  });
  const rows = [];
  for (const raw of pairs) {
    const pair = await evaluate(raw, today);
    if (pair.outDay) continue;
    const done = await doneSet([pair.inviterId, pair.inviteeId], today);
    const count = pair.count + (done.size === 2 ? 1 : 0);
    if (count > 0) rows.push({ id: pair.id, count, record: Math.max(pair.record, count), people: [pair.inviter, pair.invitee] });
  }
  return rows.sort((a, b) => b.count - a.count || b.record - a.record).slice(0, 10);
};

/** No perfil: a chama atual da pessoa, o melhor recorde e os selos. */
const profile = async (viewer, userId, now = new Date()) => {
  const churchId = requireChurch(viewer);
  const person = await prisma().user.findUnique({ where: { id: String(userId || '') }, select: { id: true, churchId: true } });
  if (!person || person.churchId !== churchId) throw new NotFoundError(tr('Membro não encontrado'));
  const today = dayOf(now);
  const all = await prisma().flamePair.findMany({
    where: { status: { in: ['active', 'ended'] }, OR: [{ inviterId: person.id }, { inviteeId: person.id }] },
    include: { inviter: { select: PERSON }, invitee: { select: PERSON } },
  });
  let current = null;
  let best = 0;
  for (const raw of all) {
    let pair = raw;
    let count = 0;
    if (pair.status === 'active') {
      pair = await evaluate(raw, today);
      const done = await doneSet([pair.inviterId, pair.inviteeId], today);
      count = pair.outDay ? 0 : pair.count + (done.size === 2 ? 1 : 0);
      const partner = partnerOf(pair, person.id);
      current = { partner: { id: partner.id, name: partner.name, profileImage: partner.profileImage || null }, count, out: !!pair.outDay };
    }
    best = Math.max(best, pair.record, count);
  }
  return { current, best, seals: MILESTONES.filter((m) => best >= m) };
};

/* ─── Aviso das 20h ──────────────────────────────────────────── */
/** Às 20h (da igreja), uma vez por dia: as duplas em que ninguém fez a missão recebem um aviso. */
const runReminders = async (now = new Date()) => {
  if (clockOf(now).hour < REMINDER_HOUR) return { skipped: 'cedo' };
  const today = dayOf(now);
  try {
    await prisma().appSetting.create({ data: { key: `flame-reminder:${today}`, value: now.toISOString() } });
  } catch (error) {
    if (error?.code === 'P2002') return { skipped: 'feito' };
    throw error;
  }
  const pairs = await prisma().flamePair.findMany({ where: { status: 'active', outDay: null } });
  let sent = 0;
  for (const raw of pairs) {
    const pair = await evaluate(raw, today);
    if (pair.outDay) continue;
    const ids = [pair.inviterId, pair.inviteeId];
    const done = await doneSet(ids, today);
    if (done.size) continue;
    const graceUsed = !!(await prisma().flameDay.findFirst({ where: { pairId: pair.id, state: 'grace', day: { gte: weekOf(today), lte: today } }, select: { id: true } }));
    const message = () => (pair.count === 0
      ? { title: tr('🔥 A chama de vocês ainda não acendeu'), body: tr('Façam os dois a missão de hoje (1 minuto).') }
      : graceUsed
        ? { title: tr('🔥 A chama de vocês apaga à meia-noite'), body: pair.count === 1 ? tr('{0} dia de chama. Façam a missão de hoje (1 minuto).', pair.count) : tr('{0} dias de chama. Façam a missão de hoje (1 minuto).', pair.count) }
        : { title: tr('🔥 Ninguém fez a missão hoje'), body: tr('Se ninguém fizer até a meia-noite, vocês gastam a folga da semana.') });
    await notifyUsers(ids, perLang(() => ({ type: 'flame', ...message(), linkId: pair.id, linkType: 'flame', push: true })));
    sent += 1;
  }
  return { sent };
};

let timer = null;
/** Confere a cada 5 minutos se já são 20h (o aviso sai uma vez por dia, mesmo com o servidor reiniciado). */
const startScheduler = () => {
  if (timer || process.env.NODE_ENV === 'test') return;
  const tick = () => runReminders().catch((error) => console.error('Chama Viva: falha no aviso das 20h:', error.message));
  timer = setInterval(tick, 5 * 60 * 1000);
  timer.unref?.();
  setTimeout(tick, 30 * 1000).unref?.();
};

module.exports = {
  MILESTONES, NUDGES_PER_DAY,
  state, readVerse, progress, invite, accept, decline, cancel, end, relight, nudge, candidates, ranking, profile,
  runReminders, startScheduler, evaluate, verseOfDay, hoursLeft, weekOf, addDays,
};
