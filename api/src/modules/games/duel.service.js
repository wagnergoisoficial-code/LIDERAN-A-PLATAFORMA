// Duelo de igrejas ao vivo (área Jogos). Cada jovem joga do próprio celular e soma para a igreja dele.
//
// Não há temporizador no servidor: a fase (contagem, monte, pergunta, resposta) sai do relógio, a partir
// da hora em que o duelo começou. Assim funciona com uma ou várias instâncias da app, e quem perde a
// ligação volta para o ponto certo. Os celulares perguntam o estado ao servidor de tempos em tempos.
// As respostas certas só saem daqui depois que a pergunta fecha.
//
// Igrejas de tamanhos diferentes jogam em pé de igualdade: o placar é a média de quem respondeu.
const { getPrismaClient } = require('../../config/database');
const { ValidationError, NotFoundError, ForbiddenError } = require('../../shared/errors/AppError');
const { requireChurch } = require('../../shared/utils/church.util');
const points = require('../points/points.service');
const { shuffle } = require('./quiz.service');
const BANK = require('./duel-questions');
const BANK_EN = require('./duel-questions.en');
const { tr, trKey, trData, currentLang } = require('../../shared/i18n');

const prisma = () => getPrismaClient();

// Os dez montes: nome, desafio e segundos para responder
const MONTES = [
  { lv: 1, name: trKey('Carmelo'), kind: trKey('Certo ou errado?'), seconds: 12 },
  { lv: 2, name: trKey('Tabor'), kind: trKey('Quem foi?'), seconds: 14 },
  { lv: 3, name: trKey('Oliveiras'), kind: trKey('Quem disse?'), seconds: 15 },
  { lv: 4, name: trKey('Moriá'), kind: trKey('Complete o versículo'), seconds: 16 },
  { lv: 5, name: trKey('Nebo'), kind: trKey('Linha do tempo'), seconds: 35 },
  { lv: 6, name: trKey('Gilboa'), kind: trKey('O intruso'), seconds: 20 },
  { lv: 7, name: trKey('Gerizim'), kind: trKey('Que livro é?'), seconds: 22 },
  { lv: 8, name: trKey('Sinai'), kind: trKey('Palavra trocada'), seconds: 30 },
  { lv: 9, name: trKey('Hermom'), kind: trKey('Detalhe de escriba'), seconds: 22 },
  { lv: 10, name: trKey('Ararate'), kind: trKey('Quem é?'), seconds: 32 },
];
const ONE_MONTE = 7;           // perguntas quando se escolhe um monte só (na subida é uma por monte)
const RISK = 6;                // deste monte em diante, errar tira pontos
const START_MS = 4000;         // 3, 2, 1
const INTRO_MS = 4000;         // o monte novo aparece
const SHORT_INTRO_MS = 1200;   // outra pergunta do mesmo monte
const CLOSE_MS = 1000;         // a internet do celular pode atrasar a última resposta
const REVEAL_MS = 7000;        // a resposta certa, o versículo e o placar
const CLUES_AT = [0, 0.2, 0.4]; // monte 10: quando cada pista aparece (parte do tempo)
const WAIT_MS = 30 * 60 * 1000; // um desafio sem começar some depois disto
const AWAY_MS = 15 * 1000;     // sem sinal do celular: não se espera por ele
const SEEN_EVERY_MS = 5000;
const MAX_SIDE = 60;
const MASCOTS = ['leao', 'aguia', 'cordeiro', 'peixe'];
const byId = (bank) => new Map(Object.entries(bank).flatMap(([lv, list]) => list.map((q) => [q.id, { ...q, lv: Number(lv) }])));
const BY_ID = { pt: byId(BANK), en: byId(BANK_EN) };
// A pergunta no idioma de quem pede. No mesmo duelo, cada celular pode estar num idioma: as opções têm a mesma ordem
// nos dois; na palavra trocada (monte 8) a posição muda com o texto, e a resposta é corrigida no idioma em que foi dada.
const questionById = (id) => BY_ID[currentLang()].get(id) || BY_ID.pt.get(id);

const parse = (text, fallback) => { try { return JSON.parse(text); } catch { return fallback; } };
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || tr('Jovem##jogador');
const bare = (word) => word.replace(/[.,;:!?()]/g, '');

/* ─── Relógio ────────────────────────────────────────────────── */
/**
 * Onde o duelo está: { phase, index, left, total } em ms.
 * phase: largada, monte, pergunta, fechando, resposta ou fim.
 */
const clockOf = (duel, now) => {
  const items = duel.items;
  const elapsed = now - new Date(duel.startedAt);
  let t = START_MS;
  if (elapsed < t) return { phase: 'largada', index: 0, left: t - elapsed, total: START_MS };
  for (let i = 0; i < items.length; i += 1) {
    const intro = i === 0 || items[i - 1].lv !== items[i].lv ? INTRO_MS : SHORT_INTRO_MS;
    const secs = MONTES[items[i].lv - 1].seconds * 1000;
    const open = t + intro;
    const close = open + secs;
    const shut = duel.cuts[i] ?? close + CLOSE_MS;
    const next = shut + REVEAL_MS;
    if (elapsed < open) return { phase: 'monte', index: i, left: open - elapsed, total: intro };
    if (elapsed < shut) {
      if (elapsed < close) return { phase: 'pergunta', index: i, left: close - elapsed, total: secs, spent: elapsed - open, elapsed };
      return { phase: 'fechando', index: i, left: shut - elapsed, total: CLOSE_MS, spent: secs, elapsed };
    }
    if (elapsed < next) return { phase: 'resposta', index: i, left: next - elapsed, total: REVEAL_MS };
    t = next;
  }
  return { phase: 'fim', index: items.length - 1, left: 0, total: 0, endsAt: new Date(new Date(duel.startedAt).getTime() + t) };
};

/* ─── Igrejas ────────────────────────────────────────────────── */
const teamsFor = async (churchId) => {
  const list = await prisma().congregation.findMany({ where: { churchId }, select: { id: true, name: true, scoreWithId: true }, orderBy: { name: 'asc' } });
  return points.teamsOf(list);
};
const myTeam = (user, { teams, rootOf }) => teams.find((t) => t.id === rootOf[user.congregationId]) || null;
const requirePlayer = (user) => {
  const churchId = requireChurch(user);
  if (user.role === 'guardian') throw new ForbiddenError(tr('O duelo é para os jovens'));
  return churchId;
};

/* ─── Ler o duelo ────────────────────────────────────────────── */
// Num duelo cheio, muitos celulares perguntam ao mesmo tempo: por meio segundo, todos usam a mesma leitura.
const CACHE_MS = 500;
const cache = new Map();
const forget = (id) => cache.delete(id);
const read = (id) => {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise;
  if (cache.size > 200) cache.clear();
  const promise = prisma().duel.findUnique({
    where: { id },
    include: { players: { include: { user: { select: { name: true } } }, orderBy: { createdAt: 'asc' } }, answers: true },
  }).then((row) => (row ? { ...row, items: parse(row.items, []), cuts: parse(row.cuts, {}), cutsRaw: row.cuts } : null));
  cache.set(id, { at: Date.now(), promise });
  promise.catch(() => forget(id));
  return promise;
};
const load = async (user, id) => {
  const churchId = requireChurch(user);
  const duel = await read(String(id || ''));
  if (!duel || duel.churchId !== churchId) throw new NotFoundError(tr('Este duelo não existe mais'));
  return duel;
};

/* ─── Placar ─────────────────────────────────────────────────── */
const sideScore = (duel, side) => {
  const playing = duel.players.filter((p) => p.side === side && p.answered > 0);
  const right = playing.reduce((n, p) => n + p.right, 0);
  const answered = playing.reduce((n, p) => n + p.answered, 0);
  return {
    playing: playing.length,
    score: playing.length ? Math.round(playing.reduce((n, p) => n + p.score, 0) / playing.length) : 0,
    rate: answered ? right / answered : 0,
  };
};
const winnerOf = (a, b) => {
  if (a.score !== b.score) return a.score > b.score ? 'a' : 'b';
  if (a.rate !== b.rate) return a.rate > b.rate ? 'a' : 'b';
  return 'empate';
};
const playedEnough = (duel, p) => p.answered * 2 >= duel.items.length;

/** Fecha o duelo uma vez só: grava o resultado e dá os pontos do campeonato. */
const closing = new Map();
const finish = (duel, clock, now) => {
  if (duel.finishedAt) return Promise.resolve();
  if (!closing.has(duel.id)) {
    closing.set(duel.id, (async () => {
      const a = sideScore(duel, 'a');
      const b = sideScore(duel, 'b');
      const winner = winnerOf(a, b);
      // Os pontos primeiro: se algo falhar aqui, o próximo celular tenta de novo (o refId impede dar duas vezes)
      for (const p of duel.players) {
        if (!playedEnough(duel, p)) continue;
        await points.award({ userId: p.userId, action: 'duelo', refId: `duelo:${duel.id}`, now });
        // Sem ninguém do outro lado não há vitória que valha pontos
        if (p.side === winner && a.playing && b.playing) await points.award({ userId: p.userId, action: 'duelo_vitoria', refId: `duelo:${duel.id}`, now });
      }
      await prisma().duel.updateMany({ where: { id: duel.id, finishedAt: null }, data: { finishedAt: clock.endsAt, scoreA: a.score, scoreB: b.score, winner } });
      forget(duel.id);
    })().finally(() => closing.delete(duel.id)));
  }
  return closing.get(duel.id);
};

/* ─── O que cada celular vê ──────────────────────────────────── */
const questionOf = (item, spent) => {
  const q = questionById(item.id);
  if (!q) throw new ValidationError(tr('Pergunta não encontrada'));
  if (item.lv === 8) {
    const words = q.v.split(' ');
    const at = words.findIndex((w) => bare(w) === q.c);
    words[at] = words[at].replace(q.c, q.f);
    return { type: 'palavra', words, ref: q.ref };
  }
  const options = item.order.map((i) => q.o[i]);
  if (item.lv === 5) return { type: 'ordem', options };
  if (item.lv === 10) {
    const total = MONTES[9].seconds * 1000;
    return { type: 'escolha', options, clues: q.k.filter((_, i) => spent >= CLUES_AT[i] * total), clueCount: q.k.length };
  }
  return { type: 'escolha', options, text: q.q };
};
/** A resposta certa no formato em que o celular responde: posição na tela ou, na linha do tempo, as 4 posições em ordem. */
const rightOf = (item) => {
  const q = questionById(item.id);
  if (item.lv === 8) return q.v.split(' ').findIndex((w) => bare(w) === q.c);
  if (item.lv === 5) return [0, 1, 2, 3].map((i) => item.order.indexOf(i));
  return item.order.indexOf(0);
};
const revealOf = (duel, index) => {
  const item = duel.items[index];
  const q = questionById(item.id);
  const count = (side) => {
    const ids = new Set(duel.players.filter((p) => p.side === side).map((p) => p.userId));
    const mine = duel.answers.filter((x) => x.index === index && ids.has(x.userId));
    return { right: mine.filter((x) => x.ok).length, answered: mine.length };
  };
  return {
    right: rightOf(item),
    answer: item.lv === 5 ? q.o : item.lv === 8 ? q.c : q.o[0],
    wrong: item.lv === 8 ? q.f : null,
    why: q.w,
    ref: q.ref,
    a: count('a'),
    b: count('b'),
  };
};

const mascotsOf = (duel) => {
  const pick = (id) => MASCOTS[[...String(id || '')].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % MASCOTS.length];
  const a = pick(duel.teamA);
  const b = pick(duel.teamB);
  return { a, b: a === b ? MASCOTS[(MASCOTS.indexOf(a) + 1) % MASCOTS.length] : b };
};

const prizeOf = async (user, duel) => {
  const got = await prisma().pointEvent.findMany({ where: { userId: user.id, refId: `duelo:${duel.id}` }, select: { action: true, points: true } });
  return got.filter((e) => e.action === 'duelo' || e.action === 'duelo_vitoria').reduce((n, e) => n + e.points, 0);
};

const canStart = (duel, user, now) => {
  const me = duel.players.find((p) => p.userId === user.id);
  if (!me || duel.startedAt) return false;
  if (!['a', 'b'].every((s) => duel.players.some((p) => p.side === s))) return false;
  if (duel.hostId === user.id) return true;
  // Quem criou sumiu: qualquer jogador pode começar
  const host = duel.players.find((p) => p.userId === duel.hostId);
  return !host || now - new Date(host.seenAt) > AWAY_MS;
};

const viewOf = async (user, duel, now) => {
  const me = duel.players.find((p) => p.userId === user.id) || null;
  const m = mascotsOf(duel);
  const clock = duel.startedAt ? clockOf(duel, now) : null;
  const asking = clock && ['pergunta', 'fechando'].includes(clock.phase);
  const answeredNow = clock ? new Set(duel.answers.filter((x) => x.index === clock.index).map((x) => x.userId)) : new Set();
  // Enquanto a pergunta está aberta, o placar mostra o de antes dela (senão entregava quem acertou)
  const hidden = new Map(asking ? duel.answers.filter((x) => x.index === clock.index).map((x) => [x.userId, x]) : []);
  const shown = {
    ...duel,
    players: duel.players.map((p) => {
      const h = hidden.get(p.userId);
      return h ? { ...p, score: p.score - h.points, right: p.right - (h.ok ? 1 : 0), answered: p.answered - 1 } : p;
    }),
  };
  const team = (side) => ({
    side,
    name: side === 'a' ? duel.teamAName : duel.teamBName,
    mascot: m[side],
    score: sideScore(shown, side).score,
    players: shown.players.filter((p) => p.side === side).map((p) => ({
      name: firstName(p.user?.name), me: p.userId === user.id, right: p.right,
      ...(asking ? { answered: answeredNow.has(p.userId) } : {}),
      away: now - new Date(p.seenAt) > AWAY_MS,
    })),
  });
  const view = {
    id: duel.id,
    level: duel.level,
    total: duel.items.length,
    phase: clock ? clock.phase : 'espera',
    index: clock?.index ?? 0,
    left: Math.max(0, Math.round(clock?.left ?? 0)),
    phaseTotal: clock?.total ?? 0,
    a: team('a'),
    b: duel.teamB ? team('b') : null,
    side: me?.side || null,
    host: duel.hostId === user.id,
    canStart: canStart(duel, user, now),
    canJoin: false,
  };
  if (!me && clock?.phase !== 'fim') {
    const side = myTeam(user, await teamsFor(duel.churchId));
    view.canJoin = Boolean(side && (side.id === duel.teamA || side.id === duel.teamB || !duel.teamB));
    view.noCongregation = !side;
  }
  if (clock && clock.phase !== 'largada') {
    const item = duel.items[clock.index];
    const { name, kind } = MONTES[item.lv - 1];
    view.monte = { lv: item.lv, name: trData(name), kind: trData(kind), worth: item.lv * 10, penalty: item.lv >= RISK ? item.lv * 5 : 0 };
    if (clock.phase !== 'monte') view.question = questionOf(item, asking ? clock.spent : Infinity);
    const mine = duel.answers.find((x) => x.index === clock.index && x.userId === user.id);
    if (mine && clock.phase !== 'monte') {
      view.mine = { choice: parse(mine.choice, null), ...(asking ? {} : { ok: mine.ok, points: mine.points, seconds: Math.round(mine.ms / 100) / 10 }) };
    }
    if (clock.phase === 'resposta') view.reveal = revealOf(duel, clock.index);
  }
  if (clock?.phase === 'fim') {
    const a = sideScore(duel, 'a');
    const b = sideScore(duel, 'b');
    view.result = {
      winner: duel.winner || winnerOf(a, b),
      best: [...duel.players].filter((p) => p.answered).sort((x, y) => y.score - x.score || y.right - x.right).slice(0, 3)
        .map((p) => ({ name: firstName(p.user?.name), side: p.side, score: p.score, right: p.right, me: p.userId === user.id })),
      mine: me ? { score: me.score, right: me.right, answered: me.answered, enough: playedEnough(duel, me) } : null,
      prize: me ? await prizeOf(user, duel) : 0,
      need: Math.ceil(duel.items.length / 2),
    };
  }
  return view;
};

/** O duelo agora, para quem pergunta. Também marca que o celular está vivo e fecha o duelo que acabou. */
const state = async (user, id, { now = new Date() } = {}) => {
  let duel = await load(user, id);
  const me = duel.players.find((p) => p.userId === user.id);
  if (me && !duel.finishedAt && now - new Date(me.seenAt) > SEEN_EVERY_MS) {
    await prisma().duelPlayer.updateMany({ where: { duelId: duel.id, userId: user.id }, data: { seenAt: now } });
    me.seenAt = now;
  }
  if (duel.startedAt && !duel.finishedAt) {
    const clock = clockOf(duel, now);
    if (clock.phase === 'fim') {
      await finish(duel, clock, now);
      duel = await load(user, id);
    }
  }
  return viewOf(user, duel, now);
};

/* ─── Entrada: desafios abertos ──────────────────────────────── */
/** A tela inicial do ao vivo: a igreja de quem vê, as adversárias, os desafios abertos e os pontos em jogo. */
const lobby = async (user, { now = new Date() } = {}) => {
  const churchId = requirePlayer(user);
  const all = await teamsFor(churchId);
  const mine = myTeam(user, all);
  const rows = await prisma().duel.findMany({
    where: { churchId, finishedAt: null, createdAt: { gte: new Date(now.getTime() - 2 * WAIT_MS) } },
    include: { players: { select: { side: true, userId: true } } },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });
  const open = [];
  for (const row of rows) {
    const duel = { ...row, items: parse(row.items, []), cuts: parse(row.cuts, {}) };
    if (duel.startedAt) {
      const clock = clockOf(duel, now);
      if (clock.phase === 'fim') {
        // Todos saíram antes do fim: fecha agora, para ninguém perder os pontos
        const full = await read(duel.id);
        if (full) await finish(full, clock, now);
        continue;
      }
    } else if (now - new Date(duel.createdAt) > WAIT_MS) continue;
    const m = mascotsOf(duel);
    open.push({
      id: duel.id,
      level: duel.level,
      a: { name: duel.teamAName, mascot: m.a, players: duel.players.filter((p) => p.side === 'a').length },
      b: duel.teamB ? { name: duel.teamBName, mascot: m.b, players: duel.players.filter((p) => p.side === 'b').length } : null,
      live: Boolean(duel.startedAt),
      mine: duel.players.some((p) => p.userId === user.id),
      forMe: Boolean(mine && (mine.id === duel.teamA || mine.id === duel.teamB || !duel.teamB)),
    });
  }
  return {
    team: mine ? { id: mine.id, name: mine.name } : null,
    rivals: all.teams.filter((t) => t.id !== mine?.id).map((t) => ({ id: t.id, name: t.name })),
    montes: MONTES.map(({ lv, name, kind }) => ({ lv, name: trData(name), kind: trData(kind) })),
    open,
    prize: { play: points.RULES.duelo.points, playCap: points.RULES.duelo.cap, win: points.RULES.duelo_vitoria.points, winCap: points.RULES.duelo_vitoria.cap },
  };
};

/** Sorteia as perguntas, evitando as dos últimos duelos da comunidade. */
const draw = (level, recent, rand = Math.random) => {
  const take = (lv, n) => {
    const list = BANK[lv];
    const fresh = shuffle(list.filter((q) => !recent.has(q.id)), rand);
    const rest = shuffle(list.filter((q) => recent.has(q.id)), rand);
    return [...fresh, ...rest].slice(0, n).map((q) => {
      if (lv === 8) return { lv, id: q.id };
      // Certo ou errado: "Certo" fica sempre à esquerda
      if (lv === 1) return { lv, id: q.id, order: q.o[0] === 'Certo' ? [0, 1] : [1, 0] };
      let order = shuffle([0, 1, 2, 3], rand);
      // Linha do tempo: nunca já na ordem certa
      if (lv === 5 && order.every((x, i) => x === i)) order = [1, 0, 3, 2];
      return { lv, id: q.id, order };
    });
  };
  return level ? take(level, ONE_MONTE) : MONTES.flatMap((m) => take(m.lv, 1));
};

/** Desafiar: escolhe a adversária (ou deixa aberto para qualquer igreja) e o monte (0: sobe os dez). */
const create = async (user, { rivalId = null, level = 0 } = {}, { now = new Date(), rand = Math.random } = {}) => {
  const churchId = requirePlayer(user);
  const lv = Number(level);
  if (!Number.isInteger(lv) || lv < 0 || lv > MONTES.length) throw new ValidationError(tr('Monte inválido'));
  const all = await teamsFor(churchId);
  const mine = myTeam(user, all);
  if (!mine) throw new ValidationError(tr('Escolha a sua igreja no placar, no início da Fourux, para jogar'));
  const rival = rivalId ? all.teams.find((t) => t.id === String(rivalId)) : null;
  if (rivalId && (!rival || rival.id === mine.id)) throw new ValidationError(tr('Escolha outra igreja para desafiar'));
  // Um desafio de cada vez: o anterior que não começou sai da lista
  await prisma().duel.deleteMany({ where: { hostId: user.id, startedAt: null } });
  cache.clear();
  const last = await prisma().duel.findMany({ where: { churchId, startedAt: { not: null } }, orderBy: { createdAt: 'desc' }, take: 12, select: { items: true } });
  const recent = new Set(last.flatMap((d) => parse(d.items, []).map((i) => i.id)));
  const duel = await prisma().duel.create({
    data: {
      level: lv, items: JSON.stringify(draw(lv, recent, rand)), hostId: user.id, churchId, createdAt: now,
      teamA: mine.id, teamAName: mine.name, teamB: rival?.id || null, teamBName: rival?.name || null,
      players: { create: { userId: user.id, side: 'a', seenAt: now } },
    },
  });
  return state(user, duel.id, { now });
};

/** Entrar: o lado é o da igreja da pessoa. Num desafio aberto, a primeira igreja que entra vira a adversária. */
const join = async (user, id, { now = new Date() } = {}) => {
  requirePlayer(user);
  let duel = await load(user, id);
  if (duel.players.some((p) => p.userId === user.id)) return state(user, id, { now });
  if (duel.finishedAt || (duel.startedAt && clockOf(duel, now).phase === 'fim')) throw new ValidationError(tr('Este duelo já terminou'));
  const mine = myTeam(user, await teamsFor(duel.churchId));
  if (!mine) throw new ValidationError(tr('Escolha a sua igreja no placar, no início da Fourux, para jogar'));
  if (!duel.teamB && mine.id !== duel.teamA) {
    await prisma().duel.updateMany({ where: { id: duel.id, teamB: null }, data: { teamB: mine.id, teamBName: mine.name } });
    forget(duel.id);
    duel = await load(user, id);
  }
  const side = mine.id === duel.teamA ? 'a' : mine.id === duel.teamB ? 'b' : null;
  if (!side) throw new ValidationError(tr('Este duelo é entre {0} e {1}. Você pode assistir.', duel.teamAName, duel.teamBName));
  if (duel.players.filter((p) => p.side === side).length >= MAX_SIDE) throw new ValidationError(tr('A sua igreja já está completa neste duelo'));
  try {
    await prisma().duelPlayer.create({ data: { duelId: duel.id, userId: user.id, side, seenAt: now } });
  } catch (error) {
    if (error?.code !== 'P2002') throw error; // dois toques ao mesmo tempo
  }
  forget(duel.id);
  return state(user, id, { now });
};

const start = async (user, id, { now = new Date() } = {}) => {
  forget(String(id));
  const duel = await load(user, id);
  if (!duel.startedAt) {
    if (!canStart(duel, user, now)) throw new ValidationError(tr('Falta alguém da outra igreja entrar'));
    await prisma().duel.updateMany({ where: { id: duel.id, startedAt: null }, data: { startedAt: now } });
    forget(duel.id);
  }
  return state(user, id, { now });
};

/** Sair antes de começar. Se quem sai criou o desafio, ele é cancelado. */
const leave = async (user, id) => {
  const duel = await load(user, id);
  if (duel.startedAt) return { left: false };
  if (duel.hostId === user.id) await prisma().duel.deleteMany({ where: { id: duel.id, startedAt: null } });
  else await prisma().duelPlayer.deleteMany({ where: { duelId: duel.id, userId: user.id } });
  forget(duel.id);
  return { left: true };
};

/* ─── Responder ──────────────────────────────────────────────── */
const validChoice = (item, choice) => {
  if (item.lv === 5) {
    const ok = Array.isArray(choice) && choice.length === 4 && [0, 1, 2, 3].every((i) => choice.includes(i));
    return ok ? choice : null;
  }
  const size = item.lv === 8 ? questionById(item.id).v.split(' ').length : item.order.length;
  return Number.isInteger(choice) && choice >= 0 && choice < size ? choice : null;
};

const answer = async (user, id, { index, choice: raw } = {}, { now = new Date() } = {}) => {
  const duel = await load(user, id);
  const me = duel.players.find((p) => p.userId === user.id);
  if (!me) throw new ValidationError(tr('Entre no duelo para responder'));
  if (!duel.startedAt) throw new ValidationError(tr('O duelo ainda não começou'));
  const clock = clockOf(duel, now);
  if (clock.index !== index || !['pergunta', 'fechando'].includes(clock.phase)) throw new ValidationError(tr('O tempo desta pergunta acabou'));
  const item = duel.items[index];
  const choice = validChoice(item, raw);
  if (choice === null) throw new ValidationError(tr('Resposta inválida'));

  const ok = JSON.stringify(choice) === JSON.stringify(rightOf(item));
  const total = MONTES[item.lv - 1].seconds * 1000;
  const ms = Math.min(total, Math.max(0, Math.round(clock.spent)));
  // Acerto: 10 por nível do monte, e até metade disso a mais para quem responde rápido
  const worth = ok ? item.lv * 10 + Math.round(item.lv * 5 * (1 - ms / total)) : 0;
  const lost = !ok && item.lv >= RISK ? Math.min(item.lv * 5, me.score) : 0;
  const gain = ok ? worth : lost ? -lost : 0;
  try {
    // A chave (duelo, pergunta, jovem) garante uma resposta só, mesmo com dois toques ao mesmo tempo
    await prisma().$transaction([
      prisma().duelAnswer.create({ data: { duelId: duel.id, userId: user.id, index, choice: JSON.stringify(choice), ok, ms, points: gain } }),
      prisma().duelPlayer.update({
        where: { duelId_userId: { duelId: duel.id, userId: user.id } },
        data: { score: { increment: gain }, right: { increment: ok ? 1 : 0 }, answered: { increment: 1 }, seenAt: now },
      }),
    ]);
  } catch (error) {
    if (error?.code !== 'P2002') throw error;
    throw new ValidationError(tr('Você já respondeu esta pergunta'));
  }
  forget(duel.id);

  // Todos os que estão na partida já responderam: fecha a pergunta sem esperar o relógio
  const fresh = await load(user, id);
  if (fresh.cuts[index] === undefined && clock.phase === 'pergunta') {
    const done = new Set(fresh.answers.filter((x) => x.index === index).map((x) => x.userId));
    const waiting = fresh.players.some((p) => !done.has(p.userId) && now - new Date(p.seenAt) <= AWAY_MS);
    if (!waiting) {
      const cuts = JSON.stringify({ ...fresh.cuts, [index]: Math.round(clock.elapsed) });
      await prisma().duel.updateMany({ where: { id: duel.id, cuts: fresh.cutsRaw }, data: { cuts } });
      forget(duel.id);
    }
  }
  return state(user, id, { now });
};

module.exports = {
  MONTES, ONE_MONTE, START_MS, INTRO_MS, SHORT_INTRO_MS, CLOSE_MS, REVEAL_MS, AWAY_MS, WAIT_MS,
  clockOf, draw, rightOf, lobby, create, join, start, leave, answer, state,
};
