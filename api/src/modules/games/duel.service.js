// Duelo bíblico (área Jogos). Um jovem desafia outro, de qualquer igreja da comunidade.
// Os dois respondem as mesmas 10 perguntas do Quiz, cada um quando puder (não precisam estar online juntos).
// Vence quem acertar mais; empate: quem respondeu mais rápido.
// Pontos (decisão do Wagner, dez/2026): vitória +10, derrota +2; valem até 5 duelos por dia
// e até 2 contra a mesma pessoa. Cada jovem envia até 20 desafios por dia.
// Prazos: 24 horas para aceitar e, depois de aceito, 24 horas para os dois jogarem.
const { getPrismaClient } = require('../../config/database');
const { ValidationError, NotFoundError, ForbiddenError } = require('../../shared/errors/AppError');
const { notifyUser } = require('../../shared/utils/notifier');
const points = require('../points/points.service');
const quiz = require('./quiz.service');
const { QUESTIONS } = require('./quiz-questions');

const prisma = () => getPrismaClient();

const RULES = { WIN: 'duelo_vitoria', PLAY: 'duelo_jogou', SENT_PER_DAY: 20, PER_PAIR: 2, HOURS: 24 };
const OPEN = ['pending', 'accepted'];
const PLAYER_ROLES = ['member', 'leader'];
const PERSON = { id: true, name: true, profileImage: true, churchId: true, status: true, role: true, congregation: { select: { name: true } } };
const HOUR = 60 * 60 * 1000;

const levelName = (level) => quiz.LEVELS[level - 1]?.name || `Nível ${level}`;
const parse = (text, fallback) => { try { return JSON.parse(text); } catch { return fallback; } };

/** Quem bloqueou quem (nos dois sentidos): não se desafiam. */
const blocked = async (a, b) => {
  const row = await prisma().blockedUser.findFirst({
    where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] },
    select: { blockerId: true },
  });
  return Boolean(row);
};

/** Desafios que a pessoa enviou hoje (dia de Connecticut). */
const sentToday = async (userId, now) => {
  const day = points.dayOf(now);
  const since = new Date(now.getTime() - 26 * HOUR); // folga do fuso; o filtro de dia vem logo abaixo
  const rows = await prisma().quizDuel.findMany({ where: { challengerId: userId, createdAt: { gte: since } }, select: { createdAt: true } });
  return rows.filter((r) => points.dayOf(new Date(r.createdAt)) === day).length;
};

/* ─── Placar de cada jogador ─────────────────────────────────── */
/** { played, finished, correct, ms }: ms soma o tempo das respostas (pergunta sem resposta conta o tempo todo). */
const scoreOf = (round, level) => {
  if (!round) return { played: false, finished: false, correct: 0, ms: Infinity };
  const limit = (quiz.LEVELS[level - 1]?.seconds || 20) * 1000;
  const results = parse(round.results, []);
  const total = parse(round.items, []).length || quiz.ROUND;
  const ms = results.reduce((n, r) => n + Math.min(limit, r.timeout ? limit : Number(r.ms) || limit), 0) + (total - results.length) * limit;
  return { played: results.length > 0, finished: Boolean(round.finishedAt), correct: round.correct || 0, ms };
};

/** Quem venceu: mais acertos; empate, menos tempo; empate total, ninguém. */
const winnerOf = (duel, a, b) => {
  if (!a.played && !b.played) return null;
  if (a.correct !== b.correct) return a.correct > b.correct ? duel.challengerId : duel.opponentId;
  if (a.ms !== b.ms) return a.ms < b.ms ? duel.challengerId : duel.opponentId;
  return null;
};

/* ─── O duelo como o celular vê ──────────────────────────────── */
const loadDuel = async (id) => prisma().quizDuel.findUnique({
  where: { id: String(id || '') },
  include: {
    challenger: { select: PERSON },
    opponent: { select: PERSON },
    rounds: { select: { id: true, userId: true, correct: true, results: true, items: true, finishedAt: true, current: true } },
  },
});

const personOf = (p) => ({ id: p.id, name: p.name, profileImage: p.profileImage || null, congregation: p.congregation?.name || null });

const viewFor = async (user, duel, now = new Date()) => {
  const mine = duel.challengerId === user.id;
  const meRound = duel.rounds.find((r) => r.userId === user.id);
  const otherRound = duel.rounds.find((r) => r.userId !== user.id);
  const me = scoreOf(meRound, duel.level);
  const other = scoreOf(otherRound, duel.level);
  const finished = duel.status === 'finished';
  // O placar do outro só aparece depois que eu termino (para ninguém jogar sabendo o alvo)
  const reveal = finished || me.finished;
  let myPoints = 0;
  if (finished) {
    const ev = await prisma().pointEvent.findMany({ where: { userId: user.id, refId: { startsWith: `duel:${duel.id}:` } }, select: { points: true } });
    myPoints = ev.reduce((n, e) => n + e.points, 0);
  }
  const open = OPEN.includes(duel.status) && new Date(duel.deadline) > now;
  return {
    id: duel.id,
    level: duel.level,
    levelName: levelName(duel.level),
    status: duel.status,
    deadline: duel.deadline,
    createdAt: duel.createdAt,
    sentByMe: mine,
    other: personOf(mine ? duel.opponent : duel.challenger),
    me: { played: me.played, finished: me.finished, correct: me.played ? me.correct : null, seconds: me.finished ? Math.round(me.ms / 1000) : null },
    them: reveal ? { played: other.played, finished: other.finished, correct: other.played ? other.correct : null, seconds: other.finished && other.ms !== Infinity ? Math.round(other.ms / 1000) : null } : { played: other.played, finished: other.finished, correct: null, seconds: null },
    canPlay: open && !me.finished && (mine || duel.status === 'pending' || duel.status === 'accepted'),
    canDecline: open && !mine && duel.status === 'pending' && !me.played,
    result: finished ? (duel.winnerId === user.id ? 'won' : duel.winnerId ? 'lost' : 'draw') : null,
    points: myPoints,
  };
};

/* ─── Fechar o duelo ─────────────────────────────────────────── */
/** Dá os pontos de um jogador, respeitando o limite de 2 por dia contra a mesma pessoa. */
const payPlayer = async (userId, otherId, duel, won, now) => {
  const day = points.dayOf(now);
  const vsToday = await prisma().pointEvent.count({
    where: { userId, day, action: { in: [RULES.WIN, RULES.PLAY] }, refId: { endsWith: `:${otherId}` } },
  });
  if (vsToday >= RULES.PER_PAIR) return 0;
  const got = await points.award({ userId, action: won ? RULES.WIN : RULES.PLAY, refId: `duel:${duel.id}:${otherId}`, now });
  return got?.points || 0;
};

/** Calcula o vencedor, dá os pontos e avisa os dois. Só fecha uma vez (mesmo com duas chamadas juntas). */
const settle = async (duel, now = new Date()) => {
  // Quem não terminou até aqui fica com o que respondeu (o resto conta como erro)
  await prisma().quizRound.updateMany({ where: { duelId: duel.id, finishedAt: null }, data: { finishedAt: now } });
  const rounds = await prisma().quizRound.findMany({ where: { duelId: duel.id }, select: { userId: true, correct: true, results: true, items: true, finishedAt: true } });
  const a = scoreOf(rounds.find((r) => r.userId === duel.challengerId), duel.level);
  const b = scoreOf(rounds.find((r) => r.userId === duel.opponentId), duel.level);
  const winnerId = winnerOf(duel, a, b);
  const closed = await prisma().quizDuel.updateMany({
    where: { id: duel.id, status: { in: OPEN } },
    data: { status: 'finished', finishedAt: now, winnerId },
  });
  if (!closed.count) return null; // outra chamada já fechou

  const paid = {};
  for (const [id, other, s] of [[duel.challengerId, duel.opponentId, a], [duel.opponentId, duel.challengerId, b]]) {
    paid[id] = s.played ? await payPlayer(id, other, duel, winnerId === id, now) : 0;
  }
  const names = { [duel.challengerId]: duel.challenger, [duel.opponentId]: duel.opponent };
  const label = (p) => `${p?.name || 'Jovem'}${p?.congregation?.name ? ` (${p.congregation.name})` : ''}`;
  for (const [id, other, mine, theirs] of [[duel.challengerId, duel.opponentId, a, b], [duel.opponentId, duel.challengerId, b, a]]) {
    const score = `${mine.correct} × ${theirs.correct}`;
    const title = winnerId === id ? `⚔️ Você venceu o duelo contra ${label(names[other])}` : winnerId ? `⚔️ ${label(names[other])} venceu o duelo` : '⚔️ O duelo empatou';
    const body = `${score} no nível ${levelName(duel.level)}${paid[id] ? `. +${paid[id]} pontos para a sua igreja` : ''}`;
    await notifyUser(id, { type: 'duel', title, body, linkId: duel.id, linkType: 'duelo', push: true, tag: `duelo-${duel.id}` });
  }
  return { winnerId, paid };
};

/** Prazos vencidos: pendente sem aceite vira "expirado"; aceito sem os dois terminarem é fechado. */
const settleExpired = async (now = new Date(), where = {}) => {
  const due = await prisma().quizDuel.findMany({ where: { ...where, status: { in: OPEN }, deadline: { lt: now } }, select: { id: true } });
  for (const { id } of due) {
    const duel = await loadDuel(id);
    if (!duel || !OPEN.includes(duel.status)) continue;
    const anyPlayed = duel.rounds.some((r) => parse(r.results, []).length > 0);
    if (duel.status === 'pending' && !duel.rounds.some((r) => r.userId === duel.opponentId)) {
      await prisma().quizDuel.updateMany({ where: { id, status: 'pending' }, data: { status: 'expired', finishedAt: now } });
      await prisma().quizRound.updateMany({ where: { duelId: id, finishedAt: null }, data: { finishedAt: now } });
      if (anyPlayed) {
        await notifyUser(duel.challengerId, { type: 'duel', title: '⚔️ Duelo expirado', body: `${duel.opponent.name} não aceitou a tempo. Que tal desafiar outra pessoa?`, linkId: id, linkType: 'duelo', push: false });
      }
    } else {
      await settle(duel, now);
    }
  }
  return due.length;
};

/* ─── O que o app chama ──────────────────────────────────────── */
/** Gente que dá para desafiar: ativa, da comunidade, de qualquer igreja, sem bloqueio. */
const people = async (user) => require('../tags/tag.service').people(user);

/** Desafiar alguém num nível que eu já liberei no Quiz. */
const create = async (user, { opponentId, level: rawLevel } = {}, { now = new Date(), rand = Math.random } = {}) => {
  if (!user.churchId) throw new ValidationError('Escolha a sua igreja no perfil para desafiar alguém');
  const level = Number(rawLevel);
  if (!Number.isInteger(level) || level < 1 || level > quiz.LEVELS.length) throw new ValidationError('Nível inválido');
  if (level > await quiz.unlockedLevel(user.id)) throw new ValidationError('Você só pode desafiar num nível que já liberou no Quiz');
  const id = String(opponentId || '');
  if (!id || id === user.id) throw new ValidationError('Escolha outra pessoa para desafiar');
  const opponent = await prisma().user.findUnique({ where: { id }, select: PERSON });
  if (!opponent || opponent.churchId !== user.churchId || opponent.status !== 'active' || !PLAYER_ROLES.includes(opponent.role)) throw new NotFoundError('Pessoa não encontrada');
  if (await blocked(user.id, id)) throw new ForbiddenError('Não é possível desafiar esta pessoa');
  if (await sentToday(user.id, now) >= RULES.SENT_PER_DAY) throw new ValidationError(`Você já enviou ${RULES.SENT_PER_DAY} desafios hoje. Amanhã tem mais!`);
  await settleExpired(now, { OR: [{ challengerId: user.id, opponentId: id }, { challengerId: id, opponentId: user.id }] });
  const open = await prisma().quizDuel.findFirst({
    where: { status: { in: OPEN }, OR: [{ challengerId: user.id, opponentId: id }, { challengerId: id, opponentId: user.id }] },
    select: { id: true },
  });
  if (open) throw new ValidationError(`Já existe um duelo aberto entre você e ${opponent.name}. Terminem esse primeiro.`);

  const bank = QUESTIONS.filter((q) => q.level === level);
  const items = quiz.pickQuestions(bank, [], quiz.ROUND, rand).map((q) => ({ id: q.id, order: quiz.shuffle([0, 1, 2, 3], rand) }));
  const duel = await prisma().quizDuel.create({
    data: { level, items: JSON.stringify(items), challengerId: user.id, opponentId: id, deadline: new Date(now.getTime() + RULES.HOURS * HOUR) },
  });
  await notifyUser(id, {
    type: 'duel',
    title: `⚔️ ${user.name} desafiou você para um duelo bíblico`,
    body: `Nível ${levelName(level)}. Você tem 24 horas para aceitar.`,
    linkId: duel.id,
    linkType: 'duelo',
    push: true,
    tag: `duelo-${duel.id}`,
  });
  return viewFor(user, await loadDuel(duel.id), now);
};

/** Meus duelos: desafios para mim, em andamento e os últimos resultados. */
const list = async (user, { now = new Date() } = {}) => {
  await settleExpired(now, { OR: [{ challengerId: user.id }, { opponentId: user.id }] });
  const where = { OR: [{ challengerId: user.id }, { opponentId: user.id }] };
  const [open, done, sent] = await Promise.all([
    prisma().quizDuel.findMany({ where: { ...where, status: { in: OPEN } }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true } }),
    prisma().quizDuel.findMany({ where: { ...where, status: { in: ['finished', 'declined', 'expired'] } }, orderBy: { finishedAt: 'desc' }, take: 20, select: { id: true } }),
    sentToday(user.id, now),
  ]);
  const views = async (rows) => Promise.all(rows.map(async ({ id }) => viewFor(user, await loadDuel(id), now)));
  const active = await views(open);
  return {
    incoming: active.filter((d) => !d.sentByMe && d.status === 'pending' && !d.me.played),
    active: active.filter((d) => d.sentByMe || d.status !== 'pending' || d.me.played),
    finished: await views(done),
    sentToday: sent,
    sentLimit: RULES.SENT_PER_DAY,
    unlocked: await quiz.unlockedLevel(user.id),
  };
};

/** Jogar a minha parte (o desafiado aceita ao começar). Retoma de onde parou, se sair no meio. */
const play = async (user, duelId, { now = new Date() } = {}) => {
  await settleExpired(now, { id: String(duelId || '') });
  const duel = await loadDuel(duelId);
  if (!duel || (duel.challengerId !== user.id && duel.opponentId !== user.id)) throw new NotFoundError('Duelo não encontrado');
  if (!OPEN.includes(duel.status)) throw new ValidationError('Este duelo já terminou');
  const existing = duel.rounds.find((r) => r.userId === user.id);
  if (existing?.finishedAt) throw new ValidationError('Você já jogou este duelo. Agora é esperar o resultado.');
  if (existing) return quiz.next(user, existing.id, { now });

  if (duel.opponentId === user.id && duel.status === 'pending') {
    await prisma().quizDuel.updateMany({
      where: { id: duel.id, status: 'pending' },
      data: { status: 'accepted', acceptedAt: now, deadline: new Date(now.getTime() + RULES.HOURS * HOUR) },
    });
  }
  let round;
  try {
    round = await prisma().quizRound.create({ data: { userId: user.id, duelId: duel.id, level: duel.level, items: duel.items, servedAt: now } });
  } catch (error) {
    if (error?.code !== 'P2002') throw error; // dois toques juntos: usa a rodada que já foi criada
    const again = await prisma().quizRound.findFirst({ where: { duelId: duel.id, userId: user.id }, select: { id: true } });
    return quiz.next(user, again.id, { now });
  }
  return quiz.viewOf({ ...round, items: parse(duel.items, []) }, now);
};

/** Recusar um desafio (só quem foi desafiado, antes de jogar). */
const decline = async (user, duelId, { now = new Date() } = {}) => {
  const duel = await loadDuel(duelId);
  if (!duel || duel.opponentId !== user.id) throw new NotFoundError('Duelo não encontrado');
  if (duel.status !== 'pending' || duel.rounds.some((r) => r.userId === user.id)) throw new ValidationError('Não dá mais para recusar este duelo');
  await prisma().quizDuel.updateMany({ where: { id: duel.id, status: 'pending' }, data: { status: 'declined', finishedAt: now } });
  await prisma().quizRound.updateMany({ where: { duelId: duel.id, finishedAt: null }, data: { finishedAt: now } });
  await notifyUser(duel.challengerId, { type: 'duel', title: '⚔️ Duelo recusado', body: `${user.name} não aceitou o duelo desta vez.`, linkId: duel.id, linkType: 'duelo', push: false });
  return { declined: true };
};

/** Depois da última resposta da minha parte: fecha o duelo se os dois terminaram e devolve como ficou. */
const afterRun = async (user, duelId, { now = new Date() } = {}) => {
  let duel = await loadDuel(duelId);
  if (!duel) return null;
  const bothDone = [duel.challengerId, duel.opponentId].every((id) => duel.rounds.find((r) => r.userId === id)?.finishedAt);
  if (OPEN.includes(duel.status) && bothDone) {
    await settle(duel, now);
    duel = await loadDuel(duelId);
  } else if (OPEN.includes(duel.status)) {
    // Eu terminei e o outro ainda não: avisa que é a vez dele
    const otherId = duel.challengerId === user.id ? duel.opponentId : duel.challengerId;
    await notifyUser(otherId, {
      type: 'duel',
      title: `⚔️ ${user.name} já jogou o duelo`,
      body: 'Agora é a sua vez. O prazo é de 24 horas.',
      linkId: duel.id,
      linkType: 'duelo',
      push: true,
      tag: `duelo-${duel.id}`,
    });
  }
  return viewFor(user, duel, now);
};

let timer = null;
const startScheduler = () => {
  if (timer || process.env.NODE_ENV === 'test') return;
  const run = () => settleExpired().catch((error) => console.error('Duelo: falha ao fechar prazos:', error.message));
  timer = setInterval(run, 10 * 60 * 1000);
  timer.unref?.();
  setTimeout(run, 2 * 60 * 1000).unref?.();
};

module.exports = { RULES, scoreOf, winnerOf, people, create, list, play, decline, afterRun, settle, settleExpired, startScheduler };
