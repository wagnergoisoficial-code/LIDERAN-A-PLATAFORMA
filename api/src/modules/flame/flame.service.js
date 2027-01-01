// Chama Viva: sequência de dias com um amigo, e cabem até 4.
// - A chama começa no dia em que o primeiro amigo aceita (convite + aceite, só da mesma comunidade). Depois dá para
//   chamar mais dois. Uma chama por pessoa. Entre 29/12/2026 e 01/01/2027 só começava com o quarto: os grupos que
//   ficaram à espera (status forming) começam quando alguém deles abre a Fourux.
// - Se alguém sai, a chama continua com quem fica, e o lugar abre para outra pessoa.
// - Missão do dia (1 minuto): o versículo do dia (ler ou ouvir) + a pergunta do dia (a que já existe).
// - Todos fizeram no mesmo dia: a chama sobe 1 (e pontos no campeonato para cada um).
// - Folga: a dupla tem uma por semana, para os dois. No grupo de 3 ou 4 cada um tem a sua (com mais gente é
//   mais fácil alguém faltar: uma só para todos apagaria a chama quase toda semana). A segunda falta da mesma
//   pessoa na semana apaga. O primeiro dia de um grupo não gasta folga. O recorde fica guardado.
// - Quem entra com a chama já acesa conta a partir do dia seguinte, e os marcos contam desde a sua entrada.
// - Quem sai de um grupo leva o seu recorde; a chama continua com quem fica.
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
const GROUP_SIZE = 4;
// Com quantos a chama começa
const START_SIZE = 2;
// O celular só toca a estas horas quando ninguém chamou ninguém (a chama que começa sozinha): há menores no grupo
const RING_FROM = 8;
const RING_TO = 21;
// Rostos no cartão do versículo do dia
const VERSE_FACES = 5;
// Com lugar ocupado: a chama a correr ou o grupo ainda a montar-se
const LIVE = ['active', 'forming'];
const PERSON = { id: true, name: true, profileImage: true };
// A dupla (ou grupo) com quem está nela agora, por ordem de entrada
const WITH_MEMBERS = { members: { where: { status: 'active' }, include: { user: { select: PERSON } }, orderBy: { seat: 'asc' } } };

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
/** "Ana", "Ana e Bia", "Ana, Bia e Caio" */
const nameList = (people) => {
  const names = people.map((p) => firstName(p.name));
  return names.length < 2 ? names.join('') : tr('{0} e {1}', names.slice(0, -1).join(', '), names[names.length - 1]);
};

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

/* ─── Quem está na chama ─────────────────────────────────────── */
const isTaken = (error) => error?.code === 'P2002';

// Os lugares libertados: a pessoa pode entrar noutra chama
const FREE_SEAT = { status: 'left', seat: null, activeUserId: null };

// Dupla ativa sem a lista de membros (aceita pela versão anterior enquanto esta entrava no ar): cria a lista
const adopt = async (pair) => {
  let seat = 0;
  for (const userId of [pair.inviterId, pair.inviteeId]) {
    seat += 1;
    const data = { pairId: pair.id, userId, status: 'active', seat, fromDay: pair.runStart, record: pair.record, joinedAt: pair.acceptedAt };
    try {
      await prisma().flameMember.create({ data: { ...data, activeUserId: userId } });
    } catch (error) {
      if (!isTaken(error)) throw error;
      // Já está noutra chama (ou outro pedido criou esta linha agora mesmo)
      await prisma().flameMember.create({ data }).catch((again) => { if (!isTaken(again)) throw again; });
    }
  }
  return prisma().flamePair.findUnique({ where: { id: pair.id }, include: WITH_MEMBERS });
};
const complete = (pair) => (pair.members.length ? pair : adopt(pair));

const activePairOf = async (userId) => {
  const mine = await prisma().flameMember.findUnique({ where: { activeUserId: userId }, select: { pairId: true } });
  if (mine) {
    const pair = await prisma().flamePair.findUnique({ where: { id: mine.pairId }, include: WITH_MEMBERS });
    if (LIVE.includes(pair?.status)) return pair;
    // Encerrada sem libertar os lugares: liberta agora
    await prisma().flameMember.updateMany({ where: { pairId: mine.pairId, status: 'active' }, data: { ...FREE_SEAT, leftAt: new Date() } });
  }
  const old = await prisma().flamePair.findFirst({
    where: { status: 'active', members: { none: {} }, OR: [{ inviterId: userId }, { inviteeId: userId }] },
  });
  return old ? adopt(old) : null;
};

// Quem encerrou uma dupla (ou saiu de um grupo) só entra noutra chama no dia seguinte (salvo se o parceiro tinha sumido)
const inCooldown = async (userId, today) => {
  const [ended, left] = await Promise.all([
    prisma().flamePair.findFirst({ where: { endedById: userId, cooldownDay: { gte: today } }, select: { id: true } }),
    prisma().flameMember.findFirst({ where: { userId, cooldownDay: { gte: today } }, select: { id: true } }),
  ]);
  return !!ended || !!left;
};

const memberOf = (pair, userId) => pair.members.find((m) => m.userId === userId);
const othersOf = (pair, userId) => pair.members.filter((m) => m.userId !== userId);
const idsOf = (members) => members.map((m) => m.userId);
/** Quem conta para a chama neste dia (quem entrou com ela acesa só conta no dia seguinte). */
const countedOn = (pair, day) => pair.members.filter((m) => !m.fromDay || m.fromDay <= day);
/** Os dias seguidos desta pessoa, quando a chama tem count (quem entrou depois conta desde que entrou). */
const ownDays = (member, count) => Math.max(0, count - member.base);

const saveOwnRecords = async (members, count) => {
  for (const m of members) {
    const own = ownDays(m, count);
    if (own > m.record) {
      m.record = own;
      await prisma().flameMember.update({ where: { id: m.id }, data: { record: own } });
    }
  }
};

/* ─── Folgas ─────────────────────────────────────────────────── */
/** As folgas gastas desde o domingo da semana de day. */
const graceRowsSince = (pairId, day) => prisma().flameDay.findMany({
  where: { pairId, state: 'grace', day: { gte: weekOf(day) } },
  select: { day: true, missed: true },
});
/** Quem já não tem folga nesta semana. Dupla: uma para os dois. Grupo: uma para cada um. */
const withoutGrace = (counted, graceRows, day) => {
  const week = graceRows.filter((g) => weekOf(g.day) === weekOf(day));
  if (counted.length <= 2) return week.length ? idsOf(counted) : [];
  // Dias antigos não dizem quem faltou: contam para todos
  return idsOf(counted).filter((id) => week.some((g) => !g.missed || g.missed.split(',').includes(id)));
};

/* ─── Fechar os dias que já passaram ─────────────────────────── */
const evaluate = async (pair, today) => {
  if (pair.status !== 'active' || pair.outDay || !pair.runStart) return pair;
  let day = pair.evaluatedUntil ? addDays(pair.evaluatedUntil, 1) : pair.runStart;
  if (day < pair.runStart) day = pair.runStart;
  if (day >= today) return pair;

  const missions = await prisma().flameMission.findMany({
    where: { userId: { in: idsOf(pair.members) }, day: { gte: day, lt: today }, doneAt: { not: null } },
    select: { userId: true, day: true },
  });
  const done = new Set(missions.map((m) => `${m.userId}|${m.day}`));
  const graceRows = await graceRowsSince(pair.id, day);

  let { count, record } = pair;
  let peak = count;
  let last = pair.evaluatedUntil;
  let outDay = null;
  let outCount = null;
  const rows = [];
  while (day < today) {
    const counted = countedOn(pair, day);
    const missing = idsOf(counted).filter((id) => !done.has(`${id}|${day}`));
    const missed = missing.join(',') || null;
    const noGrace = withoutGrace(counted, graceRows, day);
    let state;
    if (!missing.length) {
      count += 1;
      state = 'lit';
    } else if (counted.length > 2 && day === pair.runStart) {
      // Primeiro dia do grupo (ou de reacender): se nem todos chegaram a tempo, começa amanhã sem gastar folga
      last = day;
      day = addDays(day, 1);
      continue;
    } else if (!missing.some((id) => noGrace.includes(id))) {
      graceRows.push({ day, missed });
      state = 'grace';
    } else {
      state = 'out';
      outDay = day;
      outCount = count;
    }
    peak = Math.max(peak, count);
    record = Math.max(record, count);
    rows.push({ day, state, missed, count: state === 'out' ? 0 : count });
    last = day;
    if (state === 'out') { count = 0; break; }
    day = addDays(day, 1);
  }

  for (const row of rows) {
    await prisma().flameDay.upsert({
      where: { pairId_day: { pairId: pair.id, day: row.day } },
      create: { pairId: pair.id, ...row },
      update: { state: row.state, count: row.count, missed: row.missed },
    });
  }
  const data = { evaluatedUntil: last, count, record, ...(outDay && { outDay, outCount }) };
  await prisma().flamePair.update({ where: { id: pair.id }, data });
  await saveOwnRecords(pair.members, peak);
  return { ...pair, ...data };
};

const relightPair = async (pair, today) => {
  const data = { outDay: null, outCount: null, count: 0, runStart: today, evaluatedUntil: addDays(today, -1) };
  await prisma().flamePair.update({ where: { id: pair.id }, data });
  await prisma().flameMember.updateMany({ where: { pairId: pair.id, status: 'active' }, data: { base: 0 } });
  return { ...pair, ...data, members: pair.members.map((m) => ({ ...m, base: 0 })) };
};

const doneSet = async (userIds, day) => {
  const rows = await prisma().flameMission.findMany({ where: { userId: { in: userIds }, day, doneAt: { not: null } }, select: { userId: true } });
  return new Set(rows.map((r) => r.userId));
};

/** A chama subiu hoje: todos os que contam hoje já fizeram. */
const isLit = (pair, done, today) => {
  const counted = countedOn(pair, today);
  return pair.status === 'active' && !pair.outDay && counted.length >= 2 && counted.every((m) => done.has(m.userId));
};

// Não fez a missão nos últimos 3 dias (já estando na chama nesses dias): sumiu.
// Na dupla, o outro pode trocar na hora; no grupo, os outros podem tirar essa pessoa.
const isAway = async (pair, member, today) => {
  const joined = member.joinedAt || pair.acceptedAt;
  const since = joined ? dayOf(new Date(joined)) : pair.runStart;
  const first = addDays(today, -AWAY_DAYS);
  if (!since || since > first) return false;
  const any = await prisma().flameMission.findFirst({ where: { userId: member.userId, day: { gte: first, lt: today }, doneAt: { not: null } }, select: { id: true } });
  return !any;
};

/** A chama como cada um a vê hoje. */
const formatPair = async (pair, userId, today, now) => {
  const me = memberOf(pair, userId);
  const others = othersOf(pair, userId);
  const isGroup = pair.members.length > 2;
  const counted = countedOn(pair, today);
  const [done, graceRows, days, mine, invited] = await Promise.all([
    doneSet(idsOf(pair.members), today),
    graceRowsSince(pair.id, today),
    prisma().flameDay.findMany({ where: { pairId: pair.id, day: { gte: addDays(today, -41) } }, select: { day: true, state: true }, orderBy: { day: 'asc' } }),
    prisma().flameMission.findUnique({ where: { userId_day: { userId, day: today } } }),
    prisma().flameMember.findMany({ where: { pairId: pair.id, status: 'invited' }, include: { user: { select: PERSON } }, orderBy: { createdAt: 'asc' } }),
  ]);
  const away = new Set();
  const forming = pair.status === 'forming';
  if (!forming) for (const m of others) if (await isAway(pair, m, today)) away.add(m.userId);
  const out = pair.outDay ? { day: pair.outDay, count: pair.outCount || 0 } : null;
  const litToday = isLit(pair, done, today);
  const count = out ? 0 : pair.count + (litToday ? 1 : 0);
  const noGrace = withoutGrace(counted, graceRows, today);
  const person = (m) => ({
    id: m.user.id,
    name: m.user.name,
    profileImage: m.user.profileImage || null,
    done: done.has(m.userId),
    counts: counted.includes(m),
    away: away.has(m.userId),
  });
  const first = person(others[0]);
  return {
    id: pair.id,
    // Ainda a montar-se: a chama começa quando o grupo tiver 4
    forming,
    // Todos, com quem está a ver em primeiro
    people: [me, ...others].map(person),
    // Uma aba aberta desde antes dos grupos ainda lê o parceiro assim
    partner: { id: first.id, name: first.name, profileImage: first.profileImage },
    partnerDone: others.filter((m) => counted.includes(m)).every((m) => done.has(m.userId)),
    partnerAway: away.has(first.id),
    count,
    record: Math.max(pair.record, count),
    litToday,
    meDone: done.has(userId),
    out,
    graceLeft: !noGrace.includes(userId),
    // Grupo: quem ainda não fez hoje e já não tem folga (se faltar, a chama apaga)
    atRisk: isGroup && !out && !forming ? counted.filter((m) => !done.has(m.userId) && noGrace.includes(m.userId)).map((m) => m.userId) : [],
    since: pair.runStart,
    days,
    today,
    hoursLeft: hoursLeft(now),
    nudgesLeft: Math.max(0, NUDGES_PER_DAY - (mine?.nudges || 0)),
    invited: invited.map((i) => ({ id: i.id, to: i.user })),
    seatsLeft: Math.max(0, GROUP_SIZE - pair.members.length - invited.length),
    // Sair hoje: só entra noutra chama amanhã (salvo, na dupla, com o parceiro sumido)
    endCooldown: !forming && (isGroup || !away.size),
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

// Todos fizeram: chama +1, pontos para cada um, marcos e aviso para os outros (by: quem fechou o dia)
const lightDay = async (pair, day, now, by) => {
  const count = pair.count + 1;
  const counted = countedOn(pair, day);
  if (count > pair.record) await prisma().flamePair.update({ where: { id: pair.id }, data: { record: count } });
  await saveOwnRecords(counted, count);
  for (const { userId } of counted) await points.award({ userId, action: 'chama', refId: `${pair.id}:${day}`, now });
  for (const m of counted) {
    const own = ownDays(m, count);
    if (MILESTONES.includes(own)) await points.award({ userId: m.userId, action: `chama_${own}`, refId: `${pair.id}:${pair.runStart}:${own}`, now });
  }
  for (const { userId } of counted.filter((m) => m.userId !== by?.id)) {
    await notifyUser(userId, perLang(() => {
      const days = count === 1 ? tr('A chama de vocês acendeu.') : tr('São {0} dias seguidos.', count);
      return {
        type: 'flame',
        title: tr('🔥 A chama subiu para {0}!', count),
        body: by ? tr('{0} também fez a missão. {1}', firstName(by.name), days) : days,
        linkId: pair.id,
        linkType: 'flame',
        push: true,
      };
    }));
  }
  return count;
};

// Alguém terminou a missão: se era quem faltava, a chama sobe
const onDone = async (user, day, now) => {
  let pair = await activePairOf(user.id);
  if (pair?.status !== 'active') return null;
  pair = await evaluate(pair, day);
  // Chama apagada: fazer a missão reacende (começa do 1)
  if (pair.outDay) pair = await relightPair(pair, day);
  const counted = countedOn(pair, day);
  // Entrou hoje numa chama já acesa: a missão dela conta a partir de amanhã
  if (!counted.some((m) => m.userId === user.id)) return { pairId: pair.id, lit: false };
  if (!isLit(pair, await doneSet(idsOf(counted), day), day)) return { pairId: pair.id, lit: false };
  return { pairId: pair.id, lit: true, count: await lightDay(pair, day, now, user) };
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

/**
 * O cartão do versículo do dia no feed: o mesmo para todos, com quem já disse "Amém, li".
 * É a mesma leitura da missão da Chama Viva: dizer aqui conta lá, e vice-versa. O rosto de quem a pessoa bloqueou não aparece.
 */
const verseCard = async (user, now = new Date()) => {
  const churchId = requireChurch(user);
  const day = dayOf(now);
  const [read, blocks] = await Promise.all([
    prisma().flameMission.findMany({
      where: { day, verseAt: { not: null }, user: { churchId, status: 'active' } },
      select: { userId: true, user: { select: PERSON } },
      orderBy: { verseAt: 'desc' },
    }),
    prisma().blockedUser.findMany({ where: { blockerId: user.id }, select: { blockedId: true } }),
  ]);
  const blocked = new Set(blocks.map((b) => b.blockedId));
  return {
    day,
    verse: verseOfDay(day),
    mine: read.some((r) => r.userId === user.id),
    count: read.length,
    people: read.filter((r) => !blocked.has(r.userId)).slice(0, VERSE_FACES).map((r) => r.user),
  };
};

/* ─── O estado do jovem ──────────────────────────────────────── */
const state = async (user, now = new Date()) => {
  const churchId = requireChurch(user);
  const today = dayOf(now);
  let pair = await activePairOf(user.id);
  // Ficou à espera do quarto, quando a chama pedia 4 para começar: começa agora
  if (pair?.status === 'forming' && await startIfReady(pair.id, now)) pair = await activePairOf(user.id);
  if (pair) pair = await evaluate(pair, today);
  const [toPair, toGroup, sent, cooldown, mission] = await Promise.all([
    prisma().flamePair.findMany({ where: { churchId, status: 'pending', inviteeId: user.id }, include: { inviter: { select: PERSON } }, orderBy: { createdAt: 'desc' } }),
    prisma().flameMember.findMany({ where: { userId: user.id, status: 'invited' }, include: { pair: { include: WITH_MEMBERS } }, orderBy: { createdAt: 'desc' } }),
    prisma().flamePair.findMany({ where: { churchId, status: 'pending', inviterId: user.id }, include: { invitee: { select: PERSON } }, orderBy: { createdAt: 'asc' } }),
    inCooldown(user.id, today),
    missionOf(user, now),
  ]);
  const groupInvites = toGroup.filter((i) => LIVE.includes(i.pair.status) && i.pair.members.length).map((i) => {
    const from = memberOf(i.pair, i.invitedById) || i.pair.members[0];
    return { id: i.id, from: from.user, with: othersOf(i.pair, from.userId).map((m) => m.user) };
  });
  const waiting = pair ? [] : sent.map((s) => ({ id: s.id, to: s.invitee }));
  return {
    today,
    verse: verseOfDay(today),
    mission,
    pair: pair ? await formatPair(pair, user.id, today, now) : null,
    invites: pair ? [] : [...toPair.map((i) => ({ id: i.id, from: i.inviter, with: [] })), ...groupInvites],
    waiting,
    // Uma aba aberta desde antes dos grupos lê um convite só
    sent: waiting[0] || null,
    cooldown,
    groupSize: GROUP_SIZE,
  };
};

/* ─── Convites ───────────────────────────────────────────────── */
// Um bloqueio entre duas pessoas impede as duas na mesma chama
const assertNobodyBlocked = async (members, userId, message) => {
  for (const m of members) {
    try {
      await conversationService.assertNotBlocked(m.userId, userId);
    } catch (error) {
      throw error instanceof ForbiddenError ? new ForbiddenError(message) : error;
    }
  }
};

/** Já num grupo ou numa dupla: chama mais alguém, até serem 4 (os convites à espera também ocupam lugar). */
const inviteToGroup = async (user, pair, other) => {
  await assertNobodyBlocked(othersOf(pair, user.id), other.id, tr('{0} não pode entrar neste grupo', firstName(other.name)));
  const invited = await prisma().flameMember.findMany({ where: { pairId: pair.id, status: 'invited' }, select: { userId: true } });
  if (invited.some((i) => i.userId === other.id)) throw new ValidationError(tr('{0} já foi convidado(a)', firstName(other.name)));
  if (pair.members.length >= GROUP_SIZE) throw new ValidationError(tr('O grupo de vocês já tem {0} pessoas', GROUP_SIZE));
  if (pair.members.length + invited.length >= GROUP_SIZE) throw new ValidationError(tr('Vocês já têm convites para todos os lugares. Cancele um para chamar outra pessoa.'));
  const row = await prisma().flameMember.create({ data: { pairId: pair.id, userId: other.id, status: 'invited', invitedById: user.id } });
  await notifyUser(other.id, perLang(() => ({
    type: 'flame',
    title: tr('🔥 {0} te chamou para a Chama Viva', user.name),
    body: tr('Aceite para entrar no grupo com {0}.', nameList(pair.members.map((m) => m.user))),
    linkId: pair.id,
    linkType: 'flame',
    push: true,
  })));
  return { id: row.id };
};

const invite = async (user, toUserId, now = new Date()) => {
  const churchId = requireChurch(user);
  assertCanPair(user);
  const today = dayOf(now);
  if (!toUserId || toUserId === user.id) throw new ValidationError(tr('Escolha um amigo da sua comunidade'));
  const other = await prisma().user.findUnique({ where: { id: String(toUserId) }, select: { ...PERSON, churchId: true, status: true, role: true } });
  // Só gente da mesma comunidade: de fora nem aparece
  if (!other || other.churchId !== churchId) throw new NotFoundError(tr('Só dá para convidar alguém da sua comunidade'));
  if (!eligible(other, churchId)) throw new ValidationError(tr('{0} não pode entrar na Chama Viva agora', firstName(other.name)));
  await conversationService.assertNotBlocked(user.id, other.id);
  const mine = await activePairOf(user.id);
  if (!mine && await inCooldown(user.id, today)) throw new ValidationError(tr('Você saiu de uma chama hoje. Amanhã já pode entrar em outra.'));
  const theirPair = await activePairOf(other.id);
  if (theirPair) {
    throw new ValidationError(!mine && theirPair.members.length < GROUP_SIZE
      ? tr('{0} já está numa chama com lugar. Peça um convite para entrar nela.', firstName(other.name))
      : tr('{0} já está numa chama', firstName(other.name)));
  }
  if (mine) return inviteToGroup(user, mine, other);

  const theirs = await prisma().flamePair.findFirst({ where: { status: 'pending', inviterId: other.id, inviteeId: user.id } });
  if (theirs) throw new ValidationError(tr('{0} já te convidou. É só aceitar.', firstName(other.name)));
  // Sem chama: até 3 convites à espera. O primeiro a aceitar abre o grupo; os outros passam a convites para ele.
  const sent = await prisma().flamePair.findMany({ where: { status: 'pending', inviterId: user.id }, select: { inviteeId: true } });
  if (sent.some((s) => s.inviteeId === other.id)) throw new ValidationError(tr('{0} já foi convidado(a)', firstName(other.name)));
  if (sent.length >= GROUP_SIZE - 1) throw new ValidationError(tr('Você já tem {0} convites esperando resposta. Cancele um para chamar outra pessoa.', GROUP_SIZE - 1));
  const pair = await prisma().flamePair.create({ data: { churchId, status: 'pending', inviterId: user.id, inviteeId: other.id } });
  await notifyUser(other.id, perLang(() => ({
    type: 'flame',
    title: tr('🔥 {0} te chamou para a Chama Viva', user.name),
    body: tr('Aceite e a chama de vocês começa hoje. É 1 minuto por dia.'),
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

const groupInvite = async (id) => {
  const row = await prisma().flameMember.findUnique({ where: { id: String(id || '') }, include: { pair: { include: WITH_MEMBERS }, user: { select: PERSON } } });
  return row?.status === 'invited' ? row : null;
};

// Quem entrou numa chama: os outros convites, feitos e recebidos, deixam de valer
const closeInvites = async (userIds) => {
  await prisma().flamePair.updateMany({
    where: { status: 'pending', OR: [{ inviterId: { in: userIds } }, { inviteeId: { in: userIds } }] },
    data: { status: 'canceled' },
  });
  await prisma().flameMember.updateMany({ where: { status: 'invited', userId: { in: userIds } }, data: { status: 'canceled' } });
};

const assertFree = async (user, today) => {
  if (await activePairOf(user.id)) throw new ValidationError(tr('Você já está numa chama. Saia dela para aceitar.'));
  if (await inCooldown(user.id, today)) throw new ValidationError(tr('Você saiu de uma chama hoje. Amanhã já pode aceitar.'));
};

// Já são os que bastam: a chama começa hoje. Só uma vez, mesmo com dois a entrar ao mesmo tempo.
// notice: falso quando quem chama já avisa (o primeiro amigo aceitou).
const startIfReady = async (pairId, now, { notice = true } = {}) => {
  const today = dayOf(now);
  const pair = await prisma().flamePair.findUnique({ where: { id: pairId }, include: WITH_MEMBERS });
  if (pair.status !== 'forming' || pair.members.length < START_SIZE) return false;
  const start = { status: 'active', runStart: today, evaluatedUntil: addDays(today, -1), acceptedAt: now, count: 0 };
  const { count } = await prisma().flamePair.updateMany({ where: { id: pairId, status: 'forming' }, data: start });
  if (!count) return true;
  await prisma().flameMember.updateMany({ where: { pairId, status: 'active' }, data: { fromDay: today, base: 0 } });
  const started = { ...pair, ...start, members: pair.members.map((m) => ({ ...m, fromDay: today, base: 0 })) };
  if (notice) {
    const { hour } = clockOf(now);
    await notifyUsers(idsOf(pair.members), perLang(() => ({
      type: 'flame',
      title: tr('🔥 A chama de vocês começa hoje'),
      body: tr('Façam todos a missão de hoje (1 minuto).'),
      linkId: pairId,
      linkType: 'flame',
      push: hour >= RING_FROM && hour < RING_TO,
    })));
  }
  // Todos já tinham feito a missão de hoje
  if (isLit(started, await doneSet(idsOf(started.members), today), today)) await lightDay(started, today, now, null);
  return true;
};

/** Entrar num grupo (a montar-se ou com a chama já a correr) ou numa dupla. */
const joinGroup = async (user, row, now) => {
  const today = dayOf(now);
  await assertFree(user, today);
  const closed = async (message) => {
    await prisma().flameMember.update({ where: { id: row.id }, data: { status: 'canceled' } });
    throw new ValidationError(message);
  };
  if (!LIVE.includes(row.pair.status) || !row.pair.members.length) await closed(tr('Esta chama já foi encerrada'));
  await assertNobodyBlocked(row.pair.members, user.id, tr('Você não pode entrar neste grupo'));

  let pair = await evaluate(row.pair, today);
  for (let tries = 0; ; tries += 1) {
    const taken = pair.members.map((m) => m.seat);
    const seat = Array.from({ length: GROUP_SIZE }, (_, i) => i + 1).find((n) => !taken.includes(n));
    if (!seat) await closed(tr('Este grupo já está completo'));
    const lit = isLit(pair, await doneSet(idsOf(countedOn(pair, today)), today), today);
    // Ainda sem nenhum dia aceso: começam todos juntos hoje. Com a chama acesa: conta a partir de amanhã.
    const fresh = pair.status === 'forming' || !!pair.outDay || (pair.count === 0 && !lit);
    try {
      await prisma().flameMember.update({
        where: { id: row.id },
        data: {
          status: 'active', seat, activeUserId: user.id, joinedAt: now,
          fromDay: fresh ? today : addDays(today, 1),
          base: fresh ? 0 : pair.count + (lit ? 1 : 0),
        },
      });
      break;
    } catch (error) {
      // O lugar foi ocupado neste instante: tenta o seguinte
      if (!isTaken(error) || tries >= GROUP_SIZE) throw error;
      await assertFree(user, today);
      pair = await evaluate(await prisma().flamePair.findUnique({ where: { id: pair.id }, include: WITH_MEMBERS }), today);
    }
  }
  await closeInvites([user.id]);
  if (pair.status === 'forming' && await startIfReady(pair.id, now)) return { id: pair.id, started: true };
  const people = pair.members.length + 1;
  await notifyUsers(idsOf(pair.members), perLang(() => ({
    type: 'flame',
    title: tr('🔥 {0} entrou no grupo de vocês', user.name),
    body: tr('Agora são {0} pessoas. A chama sobe quando todos fizerem a missão.', people),
    linkId: pair.id,
    linkType: 'flame',
    push: true,
  })));
  return { id: pair.id };
};

const accept = async (user, id, now = new Date()) => {
  assertCanPair(user);
  const today = dayOf(now);
  const row = await groupInvite(id);
  if (row?.userId === user.id) return joinGroup(user, row, now);

  const pair = await pendingFor(id, 'inviteeId', user);
  await assertFree(user, today);
  if (await activePairOf(pair.inviterId)) {
    await prisma().flamePair.update({ where: { id: pair.id }, data: { status: 'canceled' } });
    throw new ValidationError(tr('{0} já está em outra chama', firstName(pair.inviter.name)));
  }
  // O primeiro a aceitar acende a chama, e ela começa hoje
  const member = (userId, seat) => prisma().flameMember.create({
    data: { pairId: pair.id, userId, status: 'active', seat, activeUserId: userId, joinedAt: now },
  });
  try {
    await prisma().$transaction([
      prisma().flamePair.update({ where: { id: pair.id }, data: { status: 'forming' } }),
      member(pair.inviterId, 1),
      member(user.id, 2),
    ]);
  } catch (error) {
    if (isTaken(error)) throw new ValidationError(tr('Um de vocês acabou de entrar em outra chama'));
    throw error;
  }
  // Os outros amigos que quem convidou tinha chamado continuam chamados, agora para o grupo
  // (com o mesmo id: o convite que eles já têm aberto continua a valer)
  const more = await prisma().flamePair.findMany({ where: { status: 'pending', inviterId: pair.inviterId }, orderBy: { createdAt: 'asc' } });
  await closeInvites([user.id, pair.inviterId]);
  for (const other of more.slice(0, GROUP_SIZE - 2)) {
    await prisma().flameMember.create({ data: { id: other.id, pairId: pair.id, userId: other.inviteeId, status: 'invited', invitedById: pair.inviterId } });
  }
  await startIfReady(pair.id, now, { notice: false });
  await notifyUser(pair.inviterId, perLang(() => ({
    type: 'flame',
    title: tr('🔥 {0} aceitou! A chama começa hoje', firstName(user.name)),
    body: tr('Façam a missão de hoje (1 minuto). Cabem até {0} na chama.', GROUP_SIZE),
    linkId: pair.id,
    linkType: 'flame',
    push: true,
  })));
  return { id: pair.id, started: true };
};

const decline = async (user, id) => {
  const row = await groupInvite(id);
  let to;
  let linkId;
  if (row?.userId === user.id) {
    await prisma().flameMember.update({ where: { id: row.id }, data: { status: 'declined' } });
    to = row.invitedById;
    linkId = row.pairId;
  } else {
    const pair = await pendingFor(id, 'inviteeId', user);
    await prisma().flamePair.update({ where: { id: pair.id }, data: { status: 'declined' } });
    to = pair.inviterId;
    linkId = pair.id;
  }
  await notifyUser(to, perLang(() => ({
    type: 'flame',
    title: tr('Chama Viva'),
    body: tr('O convite para {0} não foi aceito desta vez. Chame outro amigo.', firstName(user.name)),
    linkId,
    linkType: 'flame',
  })));
};

/** Cancelar um convite: quem o mandou ou, no grupo, qualquer um que esteja nele. */
const cancel = async (user, id) => {
  const row = await groupInvite(id);
  if (row && memberOf(row.pair, user.id)) {
    await prisma().flameMember.update({ where: { id: row.id }, data: { status: 'canceled' } });
    return;
  }
  const pair = await pendingFor(id, 'inviterId', user);
  await prisma().flamePair.update({ where: { id: pair.id }, data: { status: 'canceled' } });
};

const memberPair = async (user, pairId) => {
  const pair = await activePairOf(user.id);
  if (!pair || (pairId && pair.id !== pairId)) throw new NotFoundError(tr('Chama não encontrada'));
  return pair;
};

/* ─── Sair ───────────────────────────────────────────────────── */
/** Uma pessoa sai de uma chama com 3 ou 4 (pair já com os dias fechados): a chama continua com quem fica. */
const leaveGroup = async (pair, member, now, { cooldown = false } = {}) => {
  const today = dayOf(now);
  const done = await doneSet(idsOf(pair.members), today);
  const wasLit = isLit(pair, done, today);
  const own = member.fromDay > today ? 0 : ownDays(member, pair.outDay ? 0 : pair.count + (wasLit ? 1 : 0));
  const record = Math.max(member.record, own);
  await prisma().flameMember.update({
    where: { id: member.id },
    data: { ...FREE_SEAT, leftAt: now, record, cooldownDay: cooldown ? today : null },
  });

  const rest = { ...pair, members: othersOf(pair, member.userId) };
  // inviterId e inviteeId apontam sempre para quem ainda está na chama: apagar a conta de quem saiu não a apaga
  const swap = {};
  for (const [field, otherField] of [['inviterId', 'inviteeId'], ['inviteeId', 'inviterId']]) {
    if (pair[field] === member.userId) swap[field] = rest.members.find((m) => m.userId !== pair[otherField]).userId;
  }
  if (Object.keys(swap).length) await prisma().flamePair.update({ where: { id: pair.id }, data: swap });
  // Ficou só quem tinha entrado hoje: passam a contar já
  if (countedOn(rest, today).length < 2) {
    for (const m of rest.members) {
      m.base = Math.min(m.base, pair.count);
      m.fromDay = today;
      await prisma().flameMember.update({ where: { id: m.id }, data: { base: m.base, fromDay: today } });
    }
  }
  await notifyUsers(idsOf(rest.members), perLang(() => ({
    type: 'flame',
    title: tr('{0} saiu do grupo de vocês', firstName(member.user.name)),
    body: pair.status === 'forming' ? tr('Convidem outra pessoa para completar o grupo.') : tr('A chama continua com quem ficou. Vocês podem convidar outra pessoa.'),
    linkId: pair.id,
    linkType: 'flame',
  })));
  // Só faltava quem saiu: a chama sobe agora
  if (!wasLit && isLit(rest, done, today)) await lightDay(rest, today, now, null);
  return { record };
};

/** Um grupo a montar-se que ficou com uma pessoa só desfaz-se; os convites do grupo voltam a ser dessa pessoa. */
const dissolve = async (pair, leaverId, now) => {
  const [stays] = othersOf(pair, leaverId);
  const invited = await prisma().flameMember.findMany({ where: { pairId: pair.id, status: 'invited' }, select: { userId: true } });
  await prisma().flamePair.update({ where: { id: pair.id }, data: { status: 'ended', endedById: leaverId, endedAt: now } });
  await prisma().flameMember.updateMany({ where: { pairId: pair.id, status: 'active' }, data: { ...FREE_SEAT, leftAt: now } });
  await prisma().flameMember.updateMany({ where: { pairId: pair.id, status: 'invited' }, data: { status: 'canceled' } });
  for (const { userId } of invited) {
    await prisma().flamePair.create({ data: { churchId: pair.churchId, status: 'pending', inviterId: stays.userId, inviteeId: userId } });
  }
  await notifyUser(stays.userId, perLang(() => ({
    type: 'flame',
    title: tr('{0} saiu do grupo de vocês', firstName(memberOf(pair, leaverId).user.name)),
    body: tr('Convide outros amigos para montar o grupo.'),
    linkId: pair.id,
    linkType: 'flame',
  })));
};

/**
 * Sair: qualquer um, a qualquer hora, sem motivo; o recorde fica. Quem saiu entra noutra chama amanhã.
 * Com duas pessoas a chama encerra; com mais, continua com os outros. Antes de a chama começar, sair não custa nada.
 */
const end = async (user, pairId, now = new Date()) => {
  const today = dayOf(now);
  let pair = await memberPair(user, pairId);
  pair = await evaluate(pair, today);
  const forming = pair.status === 'forming';
  if (pair.members.length > 2) {
    const { record } = await leaveGroup(pair, memberOf(pair, user.id), now, { cooldown: !forming });
    return { record, cooldown: !forming, left: true };
  }
  if (forming) {
    await dissolve(pair, user.id, now);
    return { record: 0, cooldown: false, left: true };
  }
  const [partner] = othersOf(pair, user.id);
  const lit = isLit(pair, await doneSet(idsOf(pair.members), today), today);
  const count = pair.outDay ? 0 : pair.count + (lit ? 1 : 0);
  const record = Math.max(pair.record, count);
  const away = await isAway(pair, partner, today);
  await prisma().flamePair.update({
    where: { id: pair.id },
    data: { status: 'ended', endedById: user.id, endedAt: now, cooldownDay: away ? null : today, record },
  });
  await saveOwnRecords(pair.members, count);
  await prisma().flameMember.updateMany({ where: { pairId: pair.id, status: 'active' }, data: { ...FREE_SEAT, leftAt: now } });
  await prisma().flameMember.updateMany({ where: { pairId: pair.id, status: 'invited' }, data: { status: 'canceled' } });
  await notifyUser(partner.userId, perLang(() => ({ type: 'flame', title: tr('A dupla foi encerrada'), body: tr('Você já pode montar um grupo na Chama Viva.'), linkId: pair.id, linkType: 'flame' })));
  return { record, cooldown: !away };
};

/** No grupo, tirar quem está há 3 dias sem fazer a missão (essa pessoa pode entrar noutra chama na hora). */
const remove = async (user, pairId, targetId, now = new Date()) => {
  const today = dayOf(now);
  let pair = await memberPair(user, pairId);
  const target = othersOf(pair, user.id).find((m) => m.userId === targetId);
  if (!target || pair.members.length <= 2 || pair.status !== 'active') throw new NotFoundError(tr('Pessoa não encontrada neste grupo'));
  if (!(await isAway(pair, target, today))) throw new ValidationError(tr('Só dá para tirar quem está há {0} dias sem fazer a missão', AWAY_DAYS));
  pair = await evaluate(pair, today);
  await leaveGroup(pair, memberOf(pair, targetId), now);
  await notifyUser(targetId, perLang(() => ({
    type: 'flame',
    title: tr('Você saiu da chama do grupo'),
    body: tr('Foram {0} dias sem a missão. Você já pode entrar em outra chama quando quiser.', AWAY_DAYS),
    linkId: pair.id,
    linkType: 'flame',
  })));
  return { removed: true };
};

/** A conta vai ser apagada ou saiu da comunidade: num grupo, a chama dos outros continua. Nunca faz falhar essa ação. */
const leaveGroupOf = async (userId, now = new Date()) => {
  try {
    const pair = await activePairOf(userId);
    if (pair?.status === 'forming' && pair.members.length === 2) { await dissolve(pair, userId, now); return; }
    if (!pair || pair.members.length <= 2) return;
    const closed = await evaluate(pair, dayOf(now));
    await leaveGroup(closed, memberOf(closed, userId), now);
  } catch (error) {
    console.error('Chama Viva: não foi possível tirar a pessoa do grupo:', error.message);
  }
};

const relight = async (user, pairId, now = new Date()) => {
  const today = dayOf(now);
  let pair = await memberPair(user, pairId);
  pair = await evaluate(pair, today);
  if (!pair.outDay) return { relit: false };
  await relightPair(pair, today);
  return { relit: true };
};

/** "Chamar": quem já fez avisa quem falta, no PV e no celular. No grupo, um toque chama todos os que faltam. */
const nudge = async (user, pairId, now = new Date()) => {
  const today = dayOf(now);
  const pair = await memberPair(user, pairId);
  if (pair.status !== 'active') throw new ValidationError(tr('A chama começa quando o grupo tiver {0} pessoas', GROUP_SIZE));
  const done = await doneSet(idsOf(pair.members), today);
  if (!done.has(user.id)) throw new ValidationError(tr('Faça a sua missão primeiro'));
  const isGroup = pair.members.length > 2;
  const missing = countedOn(pair, today).filter((m) => !done.has(m.userId));
  if (!missing.length) throw new ValidationError(isGroup ? tr('Todos já fizeram hoje 🔥') : tr('Vocês dois já fizeram hoje 🔥'));
  const mine = await prisma().flameMission.findUnique({ where: { userId_day: { userId: user.id, day: today } } });
  if ((mine?.nudges || 0) >= NUDGES_PER_DAY) throw new ValidationError(tr('Você já chamou 3 vezes hoje'));
  await prisma().flameMission.update({ where: { id: mine.id }, data: { nudges: { increment: 1 } } });

  const hours = hoursLeft(now);
  let conversationId = null;
  for (const { userId } of missing) {
    try {
      const conversation = await conversationService.start(user, userId);
      await conversationService.send(user, conversation.id, storedNudge(hours), { kind: 'chama' }, { push: false });
      conversationId ||= conversation.id;
    } catch (error) {
      // No grupo, um bloqueio entre dois não impede de chamar os outros
      if (!isGroup || !(error instanceof ForbiddenError)) throw error;
      continue;
    }
    await notifyUser(userId, perLang(() => ({
      type: 'flame',
      title: tr('Salva a chama! 🔥 {0}', leftText(hours)),
      body: missing.length === 1 ? tr('{0} já fez a missão de hoje. Só falta você.', firstName(user.name)) : tr('{0} já fez a missão de hoje. Falta você.', firstName(user.name)),
      linkId: pair.id,
      linkType: 'flame',
      push: true,
    })));
  }
  return { nudgesLeft: NUDGES_PER_DAY - (mine.nudges + 1), conversationId };
};

/* ─── Listas ─────────────────────────────────────────────────── */
/** Os jovens da comunidade para convidar (quem já está numa chama aparece, mas não dá para chamar). */
const candidates = async (user) => {
  const churchId = requireChurch(user);
  const mine = await activePairOf(user.id);
  const [members, pairs, sent] = await Promise.all([
    prisma().user.findMany({ where: { churchId, status: 'active', role: { notIn: ['guardian', 'admin'] }, id: { not: user.id } }, select: { ...PERSON, lastActiveAt: true }, orderBy: { name: 'asc' } }),
    prisma().flamePair.findMany({ where: { churchId, status: { in: LIVE } }, include: WITH_MEMBERS }),
    mine
      ? prisma().flameMember.findMany({ where: { pairId: mine.id, status: 'invited' }, select: { userId: true } })
      : prisma().flamePair.findMany({ where: { status: 'pending', inviterId: user.id }, select: { inviteeId: true } }),
  ]);
  const taken = new Set(pairs.flatMap((p) => [p.inviterId, p.inviteeId, ...idsOf(p.members)]));
  const invited = new Set(sent.map((s) => s.userId || s.inviteeId));
  // Primeiro quem dá para chamar e entrou há menos tempo: o convite para quem sumiu fica sem resposta
  const seen = new Map(members.map((m) => [m.id, m.lastActiveAt ? new Date(m.lastActiveAt).getTime() : 0]));
  const free = (m) => m.available && !m.note;
  return members.map(({ lastActiveAt, ...m }) => ({
    ...m,
    available: !taken.has(m.id),
    note: taken.has(m.id) ? tr('Já está numa chama') : invited.has(m.id) ? tr('Convite enviado') : null,
  })).sort((a, b) => Number(free(b)) - Number(free(a)) || seen.get(b.id) - seen.get(a.id));
};

/** As maiores chamas da comunidade, de duplas e de grupos. */
const ranking = async (user, now = new Date()) => {
  const churchId = requireChurch(user);
  const today = dayOf(now);
  const pairs = await prisma().flamePair.findMany({ where: { churchId, status: 'active' }, include: WITH_MEMBERS });
  const rows = [];
  for (const raw of pairs) {
    const pair = await evaluate(await complete(raw), today);
    if (pair.outDay) continue;
    const count = pair.count + (isLit(pair, await doneSet(idsOf(pair.members), today), today) ? 1 : 0);
    if (count > 0) rows.push({ id: pair.id, count, record: Math.max(pair.record, count), people: pair.members.map((m) => m.user) });
  }
  return rows.sort((a, b) => b.count - a.count || b.record - a.record).slice(0, 10);
};

/** No perfil: a chama atual da pessoa (os dias dela), o melhor recorde e os selos. */
const profile = async (viewer, userId, now = new Date()) => {
  const churchId = requireChurch(viewer);
  const person = await prisma().user.findUnique({ where: { id: String(userId || '') }, select: { id: true, churchId: true } });
  if (!person || person.churchId !== churchId) throw new NotFoundError(tr('Membro não encontrado'));
  const today = dayOf(now);
  let current = null;
  let best = 0;
  let pair = await activePairOf(person.id);
  if (pair?.status === 'active') {
    pair = await evaluate(pair, today);
    const lit = isLit(pair, await doneSet(idsOf(pair.members), today), today);
    const count = pair.outDay ? 0 : ownDays(memberOf(pair, person.id), pair.count + (lit ? 1 : 0));
    const people = othersOf(pair, person.id).map((m) => ({ id: m.user.id, name: m.user.name, profileImage: m.user.profileImage || null }));
    current = { partner: people[0], people, count, out: !!pair.outDay };
    best = count;
  }
  const all = await prisma().flameMember.findMany({ where: { userId: person.id, status: { in: ['active', 'left'] } }, select: { record: true } });
  best = Math.max(best, ...all.map((m) => m.record));
  return { current, best, seals: MILESTONES.filter((m) => best >= m) };
};

/* ─── Aviso das 20h ──────────────────────────────────────────── */
/** Às 20h (da igreja), uma vez por dia: as duplas em que ninguém fez a missão, e quem falta nos grupos, recebem um aviso. */
const runReminders = async (now = new Date()) => {
  if (clockOf(now).hour < REMINDER_HOUR) return { skipped: 'cedo' };
  const today = dayOf(now);
  try {
    await prisma().appSetting.create({ data: { key: `flame-reminder:${today}`, value: now.toISOString() } });
  } catch (error) {
    if (error?.code === 'P2002') return { skipped: 'feito' };
    throw error;
  }
  const pairs = await prisma().flamePair.findMany({ where: { status: 'active', outDay: null }, include: WITH_MEMBERS });
  let sent = 0;
  for (const raw of pairs) {
    const pair = await evaluate(await complete(raw), today);
    if (pair.outDay) continue;
    const counted = countedOn(pair, today);
    const ids = idsOf(counted);
    const done = await doneSet(ids, today);
    const isGroup = counted.length > 2;
    const missing = ids.filter((id) => !done.has(id));
    // Na dupla, se um já fez, quem avisa é ele ("Chamar"). No grupo, quem falta recebe o aviso.
    if (!missing.length || (done.size && !isGroup)) continue;
    const noGrace = withoutGrace(counted, await graceRowsSince(pair.id, today), today);
    const goesOut = missing.some((id) => noGrace.includes(id));
    const message = () => {
      if (pair.count === 0) return { title: tr('🔥 A chama de vocês ainda não acendeu'), body: isGroup ? tr('Façam todos a missão de hoje (1 minuto).') : tr('Façam os dois a missão de hoje (1 minuto).') };
      if (goesOut) return { title: tr('🔥 A chama de vocês apaga à meia-noite'), body: pair.count === 1 ? tr('{0} dia de chama. Façam a missão de hoje (1 minuto).', pair.count) : tr('{0} dias de chama. Façam a missão de hoje (1 minuto).', pair.count) };
      if (done.size) return { title: tr('🔥 Falta você na chama de hoje'), body: tr('A missão leva 1 minuto. Sem ela, você gasta a sua folga da semana.') };
      return { title: tr('🔥 Ninguém fez a missão hoje'), body: isGroup ? tr('Quem não fizer até a meia-noite gasta a sua folga da semana.') : tr('Se ninguém fizer até a meia-noite, vocês gastam a folga da semana.') };
    };
    await notifyUsers(missing, perLang(() => ({ type: 'flame', ...message(), linkId: pair.id, linkType: 'flame', push: true })));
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
  MILESTONES, NUDGES_PER_DAY, GROUP_SIZE,
  state, readVerse, verseCard, progress, invite, accept, decline, cancel, end, remove, leaveGroupOf, relight, nudge, candidates, ranking, profile,
  runReminders, startScheduler, evaluate, verseOfDay, hoursLeft, weekOf, addDays,
};
