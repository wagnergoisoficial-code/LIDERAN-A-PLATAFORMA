// Duelo bíblico: desafio, limites, mesmas perguntas, vencedor por acertos e por tempo, pontos e prazos.
jest.mock('../src/shared/utils/notifier', () => {
  const sent = [];
  return { sent, notifyUser: async (userId, payload) => { sent.push({ userId, ...payload }); }, notifyUsers: async () => {}, preview: (s) => s };
});
jest.mock('../src/config/database', () => {
  const db = { users: [], events: [], rounds: [], answers: [], duels: [], blocks: [] };
  const ok = (value, cond) => {
    if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
      if ('in' in cond) return cond.in.includes(value);
      if ('not' in cond) return cond.not === null ? value !== null && value !== undefined : value !== cond.not;
      if ('endsWith' in cond) return String(value || '').endsWith(cond.endsWith);
      if ('startsWith' in cond) return String(value || '').startsWith(cond.startsWith);
      if ('lt' in cond && !('gte' in cond)) return value < cond.lt;
      if ('gte' in cond) return value >= cond.gte && (cond.lt === undefined || value < cond.lt);
    }
    return cond === null ? value === null || value === undefined : value === cond;
  };
  const match = (row, where = {}) => Object.entries(where).every(([k, c]) => (k === 'OR' ? c.some((w) => match(row, w)) : ok(row[k], c)));
  let seq = 0;
  const id = (p) => { seq += 1; return `${p}${seq}`; };
  const person = (u) => u && { ...u, congregation: u.congregationName ? { name: u.congregationName } : null };
  const duelWith = (d) => d && {
    ...d,
    challenger: person(db.users.find((u) => u.id === d.challengerId)),
    opponent: person(db.users.find((u) => u.id === d.opponentId)),
    rounds: db.rounds.filter((r) => r.duelId === d.id).map((r) => ({ ...r })),
  };
  return {
    getPrismaClient: () => ({
      db,
      user: { findUnique: async ({ where }) => person(db.users.find((u) => u.id === where.id)) || null },
      blockedUser: { findFirst: async ({ where }) => db.blocks.find((b) => match(b, where)) || null },
      pointEvent: {
        count: async ({ where }) => db.events.filter((e) => match(e, where)).length,
        findMany: async ({ where }) => db.events.filter((e) => match(e, where)),
        aggregate: async ({ where }) => ({ _sum: { points: db.events.filter((e) => match(e, where)).reduce((n, e) => n + e.points, 0) } }),
        create: async ({ data }) => {
          if (db.events.some((e) => e.userId === data.userId && e.action === data.action && e.refId === data.refId)) throw Object.assign(new Error('dup'), { code: 'P2002' });
          db.events.push({ ...data }); return data;
        },
      },
      quizDuel: {
        create: async ({ data }) => { const row = { id: id('d'), status: 'pending', acceptedAt: null, finishedAt: null, winnerId: null, createdAt: new Date(globalThis.NOW), ...data }; db.duels.push(row); return { ...row }; },
        findUnique: async ({ where }) => duelWith(db.duels.find((d) => d.id === where.id)) || null,
        findFirst: async ({ where }) => db.duels.find((d) => match(d, where)) || null,
        findMany: async ({ where }) => db.duels.filter((d) => match(d, where)).map((d) => ({ ...d })),
        updateMany: async ({ where, data }) => { const rows = db.duels.filter((d) => match(d, where)); rows.forEach((d) => Object.assign(d, data)); return { count: rows.length }; },
      },
      quizRound: {
        findFirst: async ({ where, orderBy }) => {
          const rows = db.rounds.filter((r) => match(r, where));
          if (orderBy?.level === 'desc') rows.sort((a, b) => b.level - a.level);
          return rows[0] ? { ...rows[0] } : null;
        },
        findMany: async ({ where }) => db.rounds.filter((r) => match(r, where)).map((r) => ({ ...r })),
        groupBy: async () => [],
        updateMany: async ({ where, data }) => { const rows = db.rounds.filter((r) => match(r, where)); rows.forEach((r) => Object.assign(r, data)); return { count: rows.length }; },
        create: async ({ data }) => {
          if (data.duelId && db.rounds.some((r) => r.duelId === data.duelId && r.userId === data.userId)) throw Object.assign(new Error('dup'), { code: 'P2002' });
          const row = { id: id('r'), duelId: null, results: '[]', current: 0, correct: 0, points: 0, passed: false, finishedAt: null, createdAt: new Date(), ...data };
          db.rounds.push(row); return { ...row };
        },
        update: async ({ where, data }) => { const row = db.rounds.find((r) => r.id === where.id); if (data.points?.increment) row.points += data.points.increment; return { ...row }; },
      },
      quizAnswer: {
        findMany: async () => [],
        upsert: async ({ create }) => { db.answers.push(create); return create; },
      },
    }),
  };
});

const { getPrismaClient } = require('../src/config/database');
const notifier = require('../src/shared/utils/notifier');
const duels = require('../src/modules/games/duel.service');
const quiz = require('../src/modules/games/quiz.service');
const { QUESTIONS } = require('../src/modules/games/quiz-questions');

const db = getPrismaClient().db;
const T0 = new Date(Date.UTC(2026, 11, 26, 15, 0, 0)); // 26/12, 10h em Connecticut
const at = (s) => new Date(T0.getTime() + s * 1000);
const BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));
const NAT = { id: 'nat', name: 'Natanael', churchId: 'c1' };
const SAR = { id: 'sar', name: 'Sarah', churchId: 'c1' };

const rightChoice = (roundId) => {
  const r = db.rounds.find((x) => x.id === roundId);
  const item = JSON.parse(r.items)[r.current];
  return item.order.indexOf(BY_ID.get(item.id).answer);
};
/** A parte de um jogador: acerta `hits`, levando `secs` segundos em cada resposta. */
const playPart = async (user, duelId, hits, startAt, secs = 3) => {
  let view = await duels.play(user, duelId, { now: at(startAt) });
  let t = startAt;
  let last;
  for (let i = 0; i < 10; i += 1) {
    t += secs;
    const c = rightChoice(view.roundId);
    last = await quiz.answer(user, view.roundId, i < hits ? c : (c + 1) % 4, { now: at(t) });
    if (!last.finished) { t += 1; view = await quiz.next(user, view.roundId, { now: at(t) }); }
  }
  return last;
};

beforeEach(() => {
  Object.values(db).forEach((list) => { list.length = 0; });
  notifier.sent.length = 0;
  globalThis.NOW = T0;
  db.users.push(
    { id: 'nat', name: 'Natanael', churchId: 'c1', congregationId: 'w', congregationName: 'Waterbury', status: 'active', role: 'member' },
    { id: 'sar', name: 'Sarah', churchId: 'c1', congregationId: 's', congregationName: 'Sede', status: 'active', role: 'member' },
    { id: 'ana', name: 'Ana', churchId: 'c1', congregationId: 's', congregationName: 'Sede', status: 'active', role: 'member' },
    { id: 'fora', name: 'De fora', churchId: 'c2', status: 'active', role: 'member' },
  );
});

describe('desafiar', () => {
  test('desafia alguém de outra igreja da comunidade e avisa no celular', async () => {
    const d = await duels.create(NAT, { opponentId: 'sar', level: 1 }, { now: T0 });
    expect(d).toMatchObject({ status: 'pending', sentByMe: true, levelName: 'Fácil', other: { name: 'Sarah', congregation: 'Sede' }, canPlay: true });
    expect(notifier.sent).toEqual([expect.objectContaining({ userId: 'sar', push: true, linkType: 'duelo' })]);
    expect(JSON.parse(db.duels[0].items)).toHaveLength(10);
  });

  test('regras do desafio', async () => {
    await expect(duels.create(NAT, { opponentId: 'nat', level: 1 }, { now: T0 })).rejects.toThrow('outra pessoa');
    await expect(duels.create(NAT, { opponentId: 'fora', level: 1 }, { now: T0 })).rejects.toThrow('não encontrada');
    await expect(duels.create(NAT, { opponentId: 'sar', level: 3 }, { now: T0 })).rejects.toThrow('já liberou');
    db.blocks.push({ blockerId: 'sar', blockedId: 'nat' });
    await expect(duels.create(NAT, { opponentId: 'sar', level: 1 }, { now: T0 })).rejects.toThrow('Não é possível');
  });

  test('um duelo aberto por dupla', async () => {
    await duels.create(NAT, { opponentId: 'sar', level: 1 }, { now: T0 });
    await expect(duels.create(SAR, { opponentId: 'nat', level: 1 }, { now: at(60) })).rejects.toThrow('Já existe um duelo aberto');
  });

  test('até 20 desafios por dia', async () => {
    for (let i = 0; i < 20; i += 1) db.duels.push({ id: `x${i}`, challengerId: 'nat', opponentId: `p${i}`, status: 'finished', createdAt: at(-60), deadline: at(-1) });
    await expect(duels.create(NAT, { opponentId: 'sar', level: 1 }, { now: T0 })).rejects.toThrow('20 desafios hoje');
  });
});

describe('jogar e resultado', () => {
  test('os dois recebem as mesmas perguntas, na mesma ordem', async () => {
    const d = await duels.create(NAT, { opponentId: 'sar', level: 1 }, { now: T0 });
    const a = await duels.play(NAT, d.id, { now: at(10) });
    const b = await duels.play(SAR, d.id, { now: at(20) });
    expect(b.text).toBe(a.text);
    expect(b.options).toEqual(a.options);
    expect(db.duels[0].status).toBe('accepted');
  });

  test('no duelo não há ponto por acerto nem liberação de nível', async () => {
    const d = await duels.create(NAT, { opponentId: 'sar', level: 1 }, { now: T0 });
    const last = await playPart(NAT, d.id, 10, 10);
    expect(db.events).toHaveLength(0);
    expect(await quiz.unlockedLevel('nat')).toBe(1);
    expect(last.duel).toMatchObject({ status: 'pending', me: { finished: true, correct: 10 }, them: { correct: null } });
    expect(notifier.sent.at(-1)).toMatchObject({ userId: 'sar', title: '⚔️ Natanael já jogou o duelo' });
  });

  test('vence quem acerta mais: +10 para quem vence, +2 para quem perde, e os dois são avisados', async () => {
    const d = await duels.create(NAT, { opponentId: 'sar', level: 1 }, { now: T0 });
    await playPart(NAT, d.id, 8, 10);
    const last = await playPart(SAR, d.id, 7, 200);
    expect(last.duel).toMatchObject({ status: 'finished', result: 'lost', points: 2, me: { correct: 7 }, them: { correct: 8 } });
    expect(db.events.map((e) => [e.userId, e.action, e.points])).toEqual([['nat', 'duelo_vitoria', 10], ['sar', 'duelo_jogou', 2]]);
    const results = notifier.sent.filter((n) => n.title.includes('venceu'));
    expect(results.map((n) => n.userId).sort()).toEqual(['nat', 'sar']);
    expect(results.find((n) => n.userId === 'nat').body).toBe('8 × 7 no nível Fácil. +10 pontos para a sua igreja');
  });

  test('empate nos acertos: vence quem respondeu mais rápido', async () => {
    const d = await duels.create(NAT, { opponentId: 'sar', level: 1 }, { now: T0 });
    await playPart(NAT, d.id, 6, 10, 9);
    const last = await playPart(SAR, d.id, 6, 300, 4);
    expect(last.duel).toMatchObject({ result: 'won', points: 10 });
    expect(db.duels[0].winnerId).toBe('sar');
  });

  test('contra a mesma pessoa, só 2 duelos valem ponto por dia', async () => {
    for (let n = 0; n < 3; n += 1) {
      const d = await duels.create(NAT, { opponentId: 'sar', level: 1 }, { now: at(n * 1000) });
      await playPart(NAT, d.id, 9, n * 1000 + 10);
      await playPart(SAR, d.id, 2, n * 1000 + 300);
    }
    expect(db.events.filter((e) => e.userId === 'nat').map((e) => e.points)).toEqual([10, 10]);
    expect(db.events.filter((e) => e.userId === 'sar').map((e) => e.points)).toEqual([2, 2]);
  });

  test('valem ponto até 5 duelos por dia (vitórias e derrotas somadas)', async () => {
    for (let i = 0; i < 6; i += 1) db.users.push({ id: `p${i}`, name: `P${i}`, churchId: 'c1', status: 'active', role: 'member' });
    for (let i = 0; i < 6; i += 1) {
      const d = await duels.create(NAT, { opponentId: `p${i}`, level: 1 }, { now: at(i * 1000) });
      await playPart(NAT, d.id, 9, i * 1000 + 10);
      await playPart({ id: `p${i}`, name: `P${i}`, churchId: 'c1' }, d.id, 1, i * 1000 + 300);
    }
    expect(db.events.filter((e) => e.userId === 'nat').map((e) => e.points)).toEqual([10, 10, 10, 10, 10]);
  });

  test('sair no meio e voltar: continua de onde parou', async () => {
    const d = await duels.create(NAT, { opponentId: 'sar', level: 1 }, { now: T0 });
    const first = await duels.play(NAT, d.id, { now: at(10) });
    await quiz.answer(NAT, first.roundId, rightChoice(first.roundId), { now: at(12) });
    const back = await duels.play(NAT, d.id, { now: at(500) });
    expect(back).toMatchObject({ roundId: first.roundId, index: 1 });
  });
});

describe('prazos', () => {
  test('desafio sem aceite em 24 horas expira, sem pontos', async () => {
    const d = await duels.create(NAT, { opponentId: 'sar', level: 1 }, { now: T0 });
    await playPart(NAT, d.id, 10, 10);
    globalThis.NOW = at(25 * 3600);
    await duels.settleExpired(at(25 * 3600));
    expect(db.duels[0].status).toBe('expired');
    expect(db.events).toHaveLength(0);
  });

  test('aceito, mas quem desafiou não jogou a tempo: quem jogou vence', async () => {
    const d = await duels.create(NAT, { opponentId: 'sar', level: 1 }, { now: T0 });
    await playPart(SAR, d.id, 3, 10);
    await duels.settleExpired(at(25 * 3600));
    expect(db.duels[0]).toMatchObject({ status: 'finished', winnerId: 'sar' });
    expect(db.events.map((e) => [e.userId, e.points])).toEqual([['sar', 10]]);
  });

  test('recusar avisa quem desafiou', async () => {
    const d = await duels.create(NAT, { opponentId: 'sar', level: 1 }, { now: T0 });
    await duels.decline(SAR, d.id, { now: at(60) });
    expect(db.duels[0].status).toBe('declined');
    await expect(duels.play(SAR, d.id, { now: at(70) })).rejects.toThrow('já terminou');
    await expect(duels.decline(NAT, d.id, { now: at(70) })).rejects.toThrow('não encontrado');
  });

  test('a lista separa desafios recebidos, em andamento e resultados', async () => {
    db.users.push({ id: 'leo', name: 'Leo', churchId: 'c1', status: 'active', role: 'member' });
    await duels.create(NAT, { opponentId: 'sar', level: 1 }, { now: T0 });
    await duels.create({ id: 'leo', name: 'Leo', churchId: 'c1' }, { opponentId: 'sar', level: 1 }, { now: T0 });
    const mine = await duels.list(SAR, { now: at(60) });
    expect(mine.incoming).toHaveLength(2);
    expect(mine.active).toHaveLength(0);
    const theirs = await duels.list(NAT, { now: at(60) });
    expect(theirs.active).toHaveLength(1);
    expect(theirs.sentToday).toBe(1);
  });
});
