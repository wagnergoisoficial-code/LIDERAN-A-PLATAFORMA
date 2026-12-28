// Conquista de Canaã (área Jogos): duas igrejas e dois reis do computador disputam o mapa durante uma semana.
//
// De dia, cada jovem manda a companhia dele para uma terra (uma jogada por noite, pode trocar até a hora marcada)
// e vê o que os da mesma igreja já fizeram. A jogada da outra igreja fica em segredo. Na hora marcada a noite passa:
// tudo acontece junto e o mapa muda. As regras são as mesmas do celular: public/jogos/canaa/regras.js.
//
// Igrejas de tamanhos diferentes: o exército cresce até 6 jovens e depois só se divide entre mais gente.
// Quem falta um dia não perde nada do que é seu.
const { getPrismaClient } = require('../../config/database');
const { ValidationError, NotFoundError, ForbiddenError } = require('../../shared/errors/AppError');
const { requireChurch, isLeaderOrAdmin } = require('../../shared/utils/church.util');
const points = require('../points/points.service');
const push = require('../push/push.service');
const { atHour } = require('../engage/challenge.service');
const R = require('../../../../public/jogos/canaa/regras');
const Cpu = require('../../../../public/jogos/canaa/cpu');

const prisma = () => getPrismaClient();

const NIGHTS = 7;
const HOURS = [18, 22];         // a hora do resultado: entre 18h e 22h
// Os reis atrapalham as duas igrejas, mas quase nunca passam delas (medido em simulação da semana)
const KING_LEVEL = 3;
const KING_UNITS = 2;
const KING_FORCE = 0.6;         // exército de um rei, comparado com a média das duas igrejas
const CARDS_A_WEEK = 3;         // para uma igreja com postos altos não ganhar só pelas cartas
const MIN_NIGHTS = 3;           // jogadas para ganhar os pontos da vitória
const HONRA = { noite: 5, vitoria: 10 };
const MASCOTS = ['leao', 'aguia', 'cordeiro', 'peixe'];
const KINGS = [{ name: 'Rei de Hazor' }, { name: 'Rei de Laquis' }];
// Cada semana as igrejas trocam de canto, para ninguém ficar sempre com o melhor lugar
const HOMES = [['aco', 'dib', 'bas', 'gaz'], ['dib', 'aco', 'gaz', 'bas'], ['bas', 'gaz', 'aco', 'dib'], ['gaz', 'bas', 'dib', 'aco']];
const RULES = { final: true, davi: true, arca: true, noticias: true };
const IGREJAS = 'igrejas';     // a semana entre igrejas; na partida entre jovens da mesma igreja, o scope é o id do time do placar
const MATCH_SIZE = 10;         // a partida começa sozinha com 10 na lista: dois times de 5, por sorteio
const MATCH_HOUR = 21;
const MATCH_TEAMS = ['Time Leão', 'Time Águia'];
const NO_HANDS = [-1, -1, -1, -1]; // sem alianças nesta versão

const parse = (text, fallback) => { try { return JSON.parse(text); } catch { return fallback; } };
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'Jovem';
const addDays = (day, n) => { const [y, m, d] = day.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };

/* ─── Relógio ────────────────────────────────────────────────── */
/** Faltando menos de 2 horas para a noite de hoje, a semana começa amanhã. */
const firstDay = (today, hour, now) => (atHour(today, hour) - now < 2 * 3600 * 1000 ? addDays(today, 1) : today);
/** O instante em que a noite n (1 a 7) passa. */
const fallsAt = (war, n) => atHour(addDays(war.startsOn, n - 1), war.hour);

/* ─── Igrejas ────────────────────────────────────────────────── */
const teamsFor = async (churchId) => {
  const list = await prisma().congregation.findMany({ where: { churchId }, select: { id: true, name: true, scoreWithId: true }, orderBy: { name: 'asc' } });
  return points.teamsOf(list);
};
const teamIdOf = (user, { rootOf }) => rootOf[user.congregationId] || null;
const sideOf = (war, teamId) => war.sides.findIndex((s) => s.team && s.team === teamId);

const read = (row) => row && { ...row, sides: parse(row.sides, []), state: parse(row.state, null), kings: parse(row.kings, []), history: parse(row.history, []) };
/** A temporada que está valendo (ou a última que acabou). */
const latest = async (churchId, scope = IGREJAS) => read(await prisma().canaaWar.findFirst({ where: { churchId, scope }, orderBy: { createdAt: 'desc' } }));

/* ─── A noite ────────────────────────────────────────────────── */
/** Os reis decidem quando a noite anterior passa: não veem nenhuma jogada das igrejas. */
const kingsPlan = (state) => {
  const e = R.clone(state);
  e.lados.forEach((l, s) => { if (s >= 2) { l.exercito = KING_UNITS; l.f = 30 * KING_FORCE / KING_UNITS; } });
  return [2, 3].flatMap((s) => Cpu.decide(e, s, { nivel: KING_LEVEL }).map(({ t }) => ({ s, t })));
};
/** A força de uma igreja nesta noite: cresce até 6 jovens; a Arca e a força de Davi somam uma companhia. */
const strengthOf = (state, side, count) => {
  if (!count || side < 0) return { total: 0, each: 0 };
  const total = R.forcaDaIgreja(count) + R.exercito(state, side).mais.length * R.COMPANHIA;
  return { total, each: total / count };
};
const cardsUsed = (war, side) => war.history.flatMap((h) => h.orders.filter((o) => o.s === side && o.c).map((o) => o.c));
/** Junta as jogadas da noite. Uma carta por igreja, a primeira que foi usada; cada carta uma vez por semana. */
const ordersOf = (war, moves) => {
  const e = war.state;
  const orders = [];
  const strength = [0, 1].map((side) => strengthOf(e, side, moves.filter((m) => m.side === side).length));
  for (const side of [0, 1]) {
    const used = new Set(cardsUsed(war, side));
    let card = used.size >= CARDS_A_WEEK;
    for (const m of moves.filter((x) => x.side === side).sort((a, b) => new Date(a.updatedAt) - new Date(b.updatedAt))) {
      const c = m.card && !card && !used.has(m.card) ? m.card : null;
      if (c) card = true;
      if (R.podeIr(e, side, m.land, c)) orders.push({ s: side, t: m.land, f: strength[side].each, c });
    }
  }
  const playing = strength.filter((x) => x.total);
  const mean = playing.length ? playing.reduce((n, x) => n + x.total, 0) / playing.length : 20;
  for (const k of war.kings) orders.push({ ...k, f: mean * KING_FORCE / KING_UNITS, c: null });
  return orders;
};

const winnerOf = (state) => {
  const [a, b] = state.lados.map((l) => l.pts);
  return a === b ? null : a > b ? 0 : 1;
};

const notify = async (war, userIds, night) => {
  const last = night === NIGHTS;
  const inside = war.scope !== IGREJAS;
  await push.sendToUsers(userIds, {
    title: inside ? (last ? 'Acabou a partida da sua igreja' : 'A noite passou na partida da sua igreja') : last ? 'Acabou a semana em Canaã' : 'A noite passou em Canaã',
    body: last ? 'Veja quem ficou com o mapa.' : `Veja o que aconteceu na noite ${night} e faça a jogada de amanhã.`,
    url: '/jogos/canaa/index.html',
    tag: inside ? 'canaa-partida' : 'canaa',
  });
};

/** Faz passar as noites cuja hora já chegou. Pode ser chamada por vários celulares ao mesmo tempo: só uma vale. */
const advance = async (war, now = new Date()) => {
  let w = war;
  while (w && !w.finishedAt && now >= fallsAt(w, w.night)) {
    const moves = await prisma().canaaMove.findMany({ where: { warId: w.id, night: w.night } });
    const orders = ordersOf(w, moves);
    const r = R.noite(w.state, orders, NO_HANDS);
    const day = addDays(w.startsOn, w.night - 1);
    // Os pontos primeiro: se algo falhar aqui, a próxima chamada tenta de novo (o refId impede dar duas vezes)
    // A partida entre jovens da mesma igreja não dá pontos: os dois times são da mesma igreja
    const scored = w.scope === IGREJAS;
    if (scored) for (const m of moves) await points.award({ userId: m.userId, action: 'canaa', refId: `canaa:${w.id}:${w.night}`, day, now });
    const winner = r.acabou ? winnerOf(r.e) : null;
    if (scored && winner !== null) {
      const all = await prisma().canaaMove.findMany({ where: { warId: w.id, side: winner } });
      const times = {};
      all.forEach((m) => { times[m.userId] = (times[m.userId] || 0) + 1; });
      for (const [userId, n] of Object.entries(times)) if (n >= MIN_NIGHTS) await points.award({ userId, action: 'canaa_vitoria', refId: `canaa:${w.id}`, day, now });
    }
    const data = {
      night: w.night + 1,
      state: JSON.stringify(r.e),
      history: JSON.stringify([...w.history, { e: w.state, orders, players: [0, 1].map((s) => moves.filter((m) => m.side === s).length) }]),
      kings: JSON.stringify(r.acabou ? [] : kingsPlan(r.e)),
      ...(r.acabou ? { finishedAt: fallsAt(w, w.night), winner } : {}),
    };
    const done = await prisma().canaaWar.updateMany({ where: { id: w.id, night: w.night }, data });
    if (done.count && now - fallsAt(w, w.night) < 60 * 60 * 1000) { // atrasado demais: não acorda ninguém
      const played = await prisma().canaaMove.findMany({ where: { warId: w.id }, select: { userId: true } });
      await notify(w, [...new Set(played.map((m) => m.userId))], w.night);
    }
    w = read(await prisma().canaaWar.findUnique({ where: { id: w.id } }));
  }
  return w;
};

/** Semana seguinte, com as mesmas igrejas em outro canto do mapa, se a liderança deixou ligado. */
const renew = async (war, now) => {
  const next = addDays(war.startsOn, NIGHTS);
  if (war.scope !== IGREJAS || !war.finishedAt || !war.repeat || now < atHour(next, 0)) return war;
  const today = points.dayOf(now);
  return begin({ churchId: war.churchId, createdById: war.createdById, teams: war.sides.slice(0, 2).map((s) => ({ id: s.team, name: s.name })), hour: war.hour, startsOn: firstDay(today, war.hour, now), repeat: true, now });
};
const current = async (churchId, now, scope = IGREJAS) => {
  const war = await latest(churchId, scope);
  return war ? renew(await advance(war, now), now) : null;
};

/* ─── Começar uma temporada ──────────────────────────────────── */
async function begin({ churchId, createdById, teams, hour, startsOn, repeat, now, scope = IGREJAS }) {
  const turn = await prisma().canaaWar.count({ where: { churchId, scope } });
  const state = R.nova({ terras: Object.keys(R.T), casas: HOMES[turn % HOMES.length], dias: NIGHTS, lados: teams.concat(KINGS).map(() => ({})), regras: RULES, seed: Math.floor(Math.random() * 1e9) });
  const sides = [...teams.map((t) => ({ team: t.id, name: t.name, ...(t.draw ? { draw: t.draw } : {}) })), ...KINGS.map((k) => ({ team: null, name: k.name }))].map((s, i) => ({ ...s, mascot: MASCOTS[i] }));
  try {
    return read(await prisma().canaaWar.create({
      data: { churchId, scope, createdById, startsOn, hour, repeat: Boolean(repeat), sides: JSON.stringify(sides), state: JSON.stringify(state), kings: JSON.stringify(kingsPlan(state)), createdAt: now },
    }));
  } catch (error) {
    if (error?.code !== 'P2002') throw error; // dois celulares criaram a mesma semana ao mesmo tempo
    return latest(churchId, scope);
  }
}
const start = async (user, { teamA, teamB, hour, repeat } = {}, { now = new Date() } = {}) => {
  const churchId = requireChurch(user);
  if (!isLeaderOrAdmin(user)) throw new ForbiddenError('Só a liderança começa uma temporada');
  const open = await current(churchId, now);
  if (open && !open.finishedAt) throw new ValidationError('Já existe uma temporada em andamento');
  const h = Number(hour);
  if (!Number.isInteger(h) || h < HOURS[0] || h > HOURS[1]) throw new ValidationError('Escolha uma hora entre 18h e 22h');
  const { teams } = await teamsFor(churchId);
  const pair = [teamA, teamB].map((id) => teams.find((t) => t.id === String(id)));
  if (!pair[0] || !pair[1] || pair[0].id === pair[1].id) throw new ValidationError('Escolha duas igrejas diferentes');
  const startsOn = firstDay(points.dayOf(now), h, now);
  if (await prisma().canaaWar.count({ where: { churchId, scope: IGREJAS, startsOn } })) throw new ValidationError('Já houve uma temporada começando neste dia. Tente amanhã.');
  await begin({ churchId, createdById: user.id, teams: pair, hour: h, startsOn, repeat, now });
  return view(user, { now });
};
/** Liga ou desliga o recomeço automático de cada semana. */
const setRepeat = async (user, repeat, { now = new Date() } = {}) => {
  const churchId = requireChurch(user);
  if (!isLeaderOrAdmin(user)) throw new ForbiddenError('Só a liderança muda isto');
  const war = await current(churchId, now);
  if (!war) throw new NotFoundError('Ainda não há temporada');
  await prisma().canaaWar.updateMany({ where: { id: war.id }, data: { repeat: Boolean(repeat) } });
  return view(user, { now });
};

/* ─── Posto ──────────────────────────────────────────────────── */
/** Honra: cada noite jogada e cada semana vencida. Só sobe; faltar não tira nada. */
const honorOf = async (userId) => {
  const mine = await prisma().canaaMove.findMany({ where: { userId }, include: { war: { select: { id: true, scope: true, night: true, winner: true, finishedAt: true } } } });
  const done = mine.filter((m) => m.war.scope === IGREJAS && m.night < m.war.night);
  const wars = {};
  done.forEach((m) => { (wars[m.warId] ||= { n: 0, war: m.war, side: m.side }).n += 1; });
  const wins = Object.values(wars).filter((w) => w.war.finishedAt && w.war.winner === w.side && w.n >= MIN_NIGHTS).length;
  return done.length * HONRA.noite + wins * HONRA.vitoria;
};

/* ─── Jogar ──────────────────────────────────────────────────── */
const play = async (user, { land, card = null, night } = {}, { now = new Date(), match = false } = {}) => {
  const churchId = requireChurch(user);
  if (user.role === 'guardian') throw new ForbiddenError('O jogo é para os jovens');
  const teamId = teamIdOf(user, await teamsFor(churchId));
  const war = await current(churchId, now, match ? teamId || '-' : IGREJAS);
  if (!war || war.finishedAt) throw new ValidationError(match ? 'Não há partida em andamento' : 'Não há temporada em andamento');
  if (Number(night) !== war.night) throw new ValidationError('A noite já passou. Veja o que aconteceu e jogue de novo.');
  const side = match ? await matchSide(war, user) : sideOf(war, teamId);
  if (side < 0 && match) throw new ValidationError('Entre na partida primeiro');
  if (side < 0) throw new ValidationError(`Esta semana é entre ${war.sides[0].name} e ${war.sides[1].name}.`);
  const t = String(land || '');
  const c = card ? String(card) : null;
  if (!war.state.terras[t]) throw new ValidationError('Terra inválida');
  if (c) {
    if (!R.cartasDo(R.posto(await honorOf(user.id))).includes(c)) throw new ValidationError('O seu posto ainda não tem esta carta');
    if (cardsUsed(war, side).length >= CARDS_A_WEEK) throw new ValidationError(`${match ? 'O seu time' : 'A sua igreja'} já usou as ${CARDS_A_WEEK} cartas desta semana`);
    if (cardsUsed(war, side).includes(c)) throw new ValidationError(`${match ? 'O seu time' : 'A sua igreja'} já usou esta carta nesta semana`);
    const other = await prisma().canaaMove.findFirst({ where: { warId: war.id, night: war.night, side, card: { not: null }, userId: { not: user.id } } });
    if (other) throw new ValidationError(`Alguém ${match ? 'do seu time' : 'da sua igreja'} já usou a carta desta noite`);
    const L = war.state.terras[t];
    if ((c === 'cordao' && L.o !== side) || (c === 'trombetas' && (L.o === side || L.m < 15)) || (c === 'emboscada' && (L.o < 0 || L.o === side)) || (c === 'marcha' && L.o === side)) throw new ValidationError('Esta carta não serve para esta terra');
  }
  if (!R.podeIr(war.state, side, t, c)) throw new ValidationError('Essa terra está longe demais');
  const key = { warId: war.id, night: war.night, userId: user.id };
  await prisma().canaaMove.upsert({ where: { warId_night_userId: key }, create: { ...key, side, land: t, card: c, createdAt: now, updatedAt: now }, update: { side, land: t, card: c, updatedAt: now } });
  return view(user, { now, match });
};

/* ─── Partida entre jovens da mesma igreja ───────────────────── */
// Qualquer jovem entra na lista. Com 10, a partida começa sozinha: sorteio em dois times de 5. Quem chega depois vai
// para o time menor. Corre ao lado da semana entre as igrejas, com as mesmas regras, sem pontos e sem honra.
const matchPlayers = (scope, warId) => prisma().canaaPlayer.findMany({ where: { scope, warId }, include: { user: { select: { name: true } } }, orderBy: { createdAt: 'asc' } });
const addPlayer = async (scope, warId, userId, side, now) => {
  try { await prisma().canaaPlayer.create({ data: { scope, warId, userId, side, createdAt: now } }); } catch (error) { if (error?.code !== 'P2002') throw error; }
};
// O sorteio dos 10 primeiros fica gravado na própria partida (sides[].draw), de uma vez só; quem chega depois, na tabela
const drawnSide = (war, userId) => war.sides.findIndex((s) => s.draw?.includes(userId));
const matchSide = async (war, user) => (drawnSide(war, user.id) >= 0 ? drawnSide(war, user.id) : (await prisma().canaaPlayer.findFirst({ where: { scope: war.scope, warId: war.id, userId: user.id } }))?.side ?? -1);
/** Entra numa partida que já começou, no time com menos gente. */
const enter = async (war, userId, now) => {
  if (drawnSide(war, userId) < 0) {
    const list = await matchPlayers(war.scope, war.id);
    const size = (side) => (war.sides[side].draw?.length || 0) + list.filter((p) => p.side === side).length;
    if (!list.some((p) => p.userId === userId)) await addPlayer(war.scope, war.id, userId, size(0) > size(1) ? 1 : 0, now);
  }
  await prisma().canaaPlayer.deleteMany({ where: { scope: war.scope, warId: '', userId } });
};
const shuffle = (list) => { const l = [...list]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
const requireMatchTeam = async (user) => {
  const churchId = requireChurch(user);
  if (user.role === 'guardian') throw new ForbiddenError('O jogo é para os jovens');
  const scope = teamIdOf(user, await teamsFor(churchId));
  if (!scope) throw new ValidationError('Escolha primeiro a sua igreja no seu perfil');
  return { churchId, scope };
};
const joinMatch = async (user, { now = new Date() } = {}) => {
  const { churchId, scope } = await requireMatchTeam(user);
  const war = await current(churchId, now, scope);
  if (war && !war.finishedAt) { await enter(war, user.id, now); return view(user, { now, match: true }); }
  await addPlayer(scope, '', user.id, null, now);
  const list = await matchPlayers(scope, '');
  if (list.length >= MATCH_SIZE) {
    // Vários celulares podem completar a lista juntos: begin grava uma só (com o sorteio dela) e devolve a mesma a todos
    const drawn = shuffle(list.map((p) => p.userId));
    const teams = MATCH_TEAMS.map((name, i) => ({ id: `${scope}#${i}`, name, draw: drawn.filter((_, k) => k % 2 === i) }));
    const started = await begin({ churchId, scope, createdById: user.id, teams, hour: MATCH_HOUR, startsOn: firstDay(points.dayOf(now), MATCH_HOUR, now), repeat: false, now });
    if (started.createdById === user.id) {
      await prisma().canaaPlayer.deleteMany({ where: { scope, warId: '', userId: { in: drawn } } });
      await push.sendToUsers(drawn.filter((id) => id !== user.id), { title: 'A partida da sua igreja começou', body: 'Os times já saíram. Veja o seu e faça a primeira jogada.', url: '/jogos/canaa/index.html', tag: 'canaa-partida' });
    }
  }
  return view(user, { now, match: true });
};
const leaveMatch = async (user, { now = new Date() } = {}) => {
  const { scope } = await requireMatchTeam(user);
  await prisma().canaaPlayer.deleteMany({ where: { scope, warId: '', userId: user.id } });
  return view(user, { now, match: true });
};

/* ─── O teste: quantos voltam no terceiro dia ────────────────── */
const returnOf = async (war) => {
  const moves = await prisma().canaaMove.findMany({ where: { warId: war.id }, select: { userId: true, night: true, side: true } });
  const by = {};
  moves.forEach((m) => { (by[m.userId] ||= { side: m.side, nights: [] }).nights.push(m.night); });
  const count = (side) => {
    const list = Object.values(by).filter((p) => side === null || p.side === side).map((p) => ({ first: Math.min(...p.nights), nights: p.nights }));
    // Só conta quem já teve o terceiro dia: a noite dele já passou
    const due = list.filter((p) => p.first + 2 < war.night);
    return { players: list.length, due: due.length, back: due.filter((p) => p.nights.includes(p.first + 2)).length };
  };
  return { all: count(null), sides: [count(0), count(1)] };
};

/* ─── O que cada celular vê ──────────────────────────────────── */
/** Espias: as jogadas dos outros, até agora, na terra escolhida e nas vizinhas. */
const spiesOf = (war, moves, side) => {
  const spy = moves.find((m) => m.side === side && m.card === 'espias');
  if (!spy) return null;
  const area = [spy.land, ...R.vizinhas(war.state, spy.land)];
  const seen = new Map();
  for (const o of [...moves.filter((m) => m.side !== side).map((m) => ({ s: m.side, t: m.land })), ...war.kings]) if (area.includes(o.t)) seen.set(`${o.s}${o.t}`, { s: o.s, t: o.t });
  return { land: spy.land, seen: [...seen.values()] };
};

async function view(user, { now = new Date(), match = false } = {}) {
  const churchId = requireChurch(user);
  const all = await teamsFor(churchId);
  const teamId = teamIdOf(user, all);
  const leader = isLeaderOrAdmin(user) && !match; // na partida, a liderança joga como todo mundo
  const scope = match ? teamId || '-' : IGREJAS;
  const war = await current(churchId, now, scope);
  const waiting = match ? await matchPlayers(scope, '') : [];
  // Quem estava na lista quando a partida começou entra sozinho
  if (match && war && !war.finishedAt && waiting.some((p) => p.userId === user.id)) await enter(war, user.id, now);
  const honor = await honorOf(user.id);
  const base = {
    team: all.teams.find((t) => t.id === teamId)?.name || null,
    honor,
    leader,
    points: match ? { night: 0, win: 0, minNights: MIN_NIGHTS } : { night: points.RULES.canaa.points, win: points.RULES.canaa_vitoria.points, minNights: MIN_NIGHTS },
    ...(match ? { lobby: { need: MATCH_SIZE, names: waiting.map((p) => firstName(p.user?.name)), me: waiting.some((p) => p.userId === user.id), canJoin: Boolean(teamId) && user.role !== 'guardian' } } : {}),
    ...(leader ? { teams: all.teams.map((t) => ({ id: t.id, name: t.name })), hours: HOURS } : {}),
    war: null,
  };
  if (!war) return base;
  const side = user.role === 'guardian' ? -1 : match ? await matchSide(war, user) : sideOf(war, teamId);
  const moves = war.finishedAt ? [] : await prisma().canaaMove.findMany({ where: { warId: war.id, night: war.night }, include: { user: { select: { name: true } } }, orderBy: { createdAt: 'asc' } });
  const mine = moves.filter((m) => m.side === side);
  const last = war.history.at(-1);
  const lastMove = last && side >= 0 ? await prisma().canaaMove.findFirst({ where: { warId: war.id, night: war.night - 1, userId: user.id } }) : null;
  return {
    ...base,
    war: {
      id: war.id,
      night: Math.min(war.night, NIGHTS),
      nights: NIGHTS,
      hour: war.hour,
      startsOn: war.startsOn,
      left: war.finishedAt ? 0 : Math.max(0, fallsAt(war, war.night) - now),
      finished: Boolean(war.finishedAt),
      winner: war.winner,
      repeat: war.repeat,
      side,
      sides: war.sides.map((s, i) => ({ name: s.name, mascot: s.mascot, king: !s.team, played: i < 2 ? moves.filter((m) => m.side === i).length : null })),
      state: war.state,
      each: strengthOf(war.state, side, Math.max(1, mine.length)).each,
      total: strengthOf(war.state, side, mine.length).total,
      eachWithMe: strengthOf(war.state, side, mine.length + (mine.some((m) => m.userId === user.id) ? 0 : 1)).each,
      moves: mine.map((m) => ({ name: firstName(m.user?.name), me: m.userId === user.id, land: m.land, card: m.card })),
      cardsLeft: side >= 0 ? Math.max(0, CARDS_A_WEEK - cardsUsed(war, side).length) : 0,
      cardsUsed: side >= 0 ? cardsUsed(war, side) : [],
      spies: side >= 0 ? spiesOf(war, moves, side) : null,
      last: last ? { night: war.night - 1, state: last.e, orders: last.orders, players: last.players, played: Boolean(lastMove) } : null,
      ...(leader ? { back: await returnOf(war) } : {}),
    },
  };
}

/* ─── Relógio do servidor ────────────────────────────────────── */
/** De minuto em minuto: a noite passa na hora certa mesmo sem ninguém com o jogo aberto, e o aviso sai nessa hora. */
const tick = async (now = new Date()) => {
  const open = await prisma().canaaWar.findMany({ where: { finishedAt: null } });
  for (const row of open) await advance(read(row), now);
  return open.length;
};
let timer = null;
const startScheduler = () => {
  if (timer || process.env.NODE_ENV === 'test') return;
  const run = () => tick().catch((error) => console.error('Conquista de Canaã: falha ao passar a noite:', error.message));
  timer = setInterval(run, 60 * 1000);
  timer.unref?.();
  setTimeout(run, 30 * 1000).unref?.();
};

module.exports = { NIGHTS, MIN_NIGHTS, HONRA, addDays, fallsAt, strengthOf, ordersOf, view, start, setRepeat, play, tick, startScheduler, returnOf, honorOf, joinMatch, leaveMatch, MATCH_SIZE };
