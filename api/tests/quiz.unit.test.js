// Quiz da Bíblia: sorteio inteligente, tempo no servidor, pontos por nível (até 20 por dia) e desbloqueio.
jest.mock('../src/config/database', () => {
  const db = { users: [], events: [], rounds: [], answers: [] };
  const ok = (value, cond) => {
    if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
      if ('in' in cond) return cond.in.includes(value);
      if ('not' in cond) return cond.not === null ? value !== null && value !== undefined : value !== cond.not;
      if ('gte' in cond) return value >= cond.gte && value < cond.lt;
    }
    return cond === null ? value === null || value === undefined : value === cond;
  };
  const match = (row, where = {}) => Object.entries(where).every(([k, c]) => ok(row[k], c));
  let seq = 0;
  return {
    getPrismaClient: () => ({
      db,
      user: { findUnique: async ({ where }) => db.users.find((u) => u.id === where.id) || null },
      pointEvent: {
        count: async ({ where }) => db.events.filter((e) => match(e, where)).length,
        aggregate: async ({ where }) => ({ _sum: { points: db.events.filter((e) => match(e, where)).reduce((n, e) => n + e.points, 0) } }),
        create: async ({ data }) => {
          if (db.events.some((e) => e.userId === data.userId && e.action === data.action && e.refId === data.refId)) throw Object.assign(new Error('dup'), { code: 'P2002' });
          db.events.push({ ...data }); return data;
        },
      },
      quizRound: {
        findFirst: async ({ where, orderBy }) => {
          const rows = db.rounds.filter((r) => match(r, where));
          if (orderBy?.level === 'desc') rows.sort((a, b) => b.level - a.level);
          return rows[0] ? { ...rows[0] } : null;
        },
        groupBy: async ({ where }) => {
          const by = {};
          db.rounds.filter((r) => match(r, where)).forEach((r) => { by[r.level] = Math.max(by[r.level] ?? 0, r.correct); });
          return Object.entries(by).map(([level, correct]) => ({ level: Number(level), _max: { correct } }));
        },
        updateMany: async ({ where, data }) => {
          const rows = db.rounds.filter((r) => match(r, where));
          rows.forEach((r) => Object.assign(r, data));
          return { count: rows.length };
        },
        create: async ({ data }) => {
          seq += 1;
          const row = { id: `r${seq}`, results: '[]', current: 0, correct: 0, points: 0, passed: false, finishedAt: null, createdAt: new Date(), ...data };
          db.rounds.push(row); return { ...row };
        },
        update: async ({ where, data }) => {
          const row = db.rounds.find((r) => r.id === where.id);
          if (data.points?.increment) row.points += data.points.increment;
          return { ...row };
        },
      },
      quizAnswer: {
        findMany: async ({ where }) => db.answers.filter((a) => match(a, where)),
        upsert: async ({ where, create, update }) => {
          const key = where.userId_questionId;
          const row = db.answers.find((a) => a.userId === key.userId && a.questionId === key.questionId);
          if (!row) { db.answers.push({ ...create, updatedAt: new Date() }); return create; }
          if (update.right) row.right += 1;
          if (update.wrong) row.wrong += 1;
          row.lastOk = update.lastOk; row.updatedAt = new Date();
          return row;
        },
      },
    }),
  };
});

const { getPrismaClient } = require('../src/config/database');
const quiz = require('../src/modules/games/quiz.service');
const points = require('../src/modules/points/points.service');
const { QUESTIONS } = require('../src/modules/games/quiz-questions');

const db = getPrismaClient().db;
const ANA = { id: 'ana', churchId: 'c1' };
const T0 = new Date(Date.UTC(2026, 11, 26, 15, 0, 0)); // 26/12, 10h em Connecticut
const at = (s) => new Date(T0.getTime() + s * 1000);
const BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));

// Descobre, só no teste, qual posição na tela é a certa (o celular nunca recebe isso)
const rightChoice = (roundId) => {
  const r = db.rounds.find((x) => x.id === roundId);
  const item = JSON.parse(r.items)[r.current];
  return item.order.indexOf(BY_ID.get(item.id).answer);
};
const wrongChoice = (roundId) => (rightChoice(roundId) + 1) % 4;

/** Joga uma rodada inteira: acerta as primeiras `hits` perguntas, erra o resto. */
const play = async (user, level, hits, startAt = 0) => {
  let view = await quiz.start(user, level, { now: at(startAt) });
  let last;
  for (let i = 0; i < 10; i += 1) {
    const t = startAt + i * 10 + 2;
    last = await quiz.answer(user, view.roundId, i < hits ? rightChoice(view.roundId) : wrongChoice(view.roundId), { now: at(t) });
    if (!last.finished) view = await quiz.next(user, view.roundId, { now: at(t + 1) });
  }
  return last;
};

beforeEach(() => {
  db.users.length = 0; db.events.length = 0; db.rounds.length = 0; db.answers.length = 0;
  db.users.push({ id: 'ana', churchId: 'c1', congregationId: 'g1', status: 'active', role: 'member', congregation: { name: 'Sede' } });
  db.users.push({ id: 'teo', churchId: null, status: 'active', role: 'member' });
});

describe('sorteio inteligente', () => {
  const bank = Array.from({ length: 12 }, (_, i) => ({ id: `q${i}` }));
  const history = [
    ...['q0', 'q1', 'q2', 'q3'].map((id) => ({ questionId: id, lastOk: false, updatedAt: new Date('2026-12-20') })),
    { questionId: 'q4', lastOk: true, updatedAt: new Date('2026-12-01') },
    { questionId: 'q5', lastOk: true, updatedAt: new Date('2026-12-10') },
    { questionId: 'q6', lastOk: true, updatedAt: new Date('2026-12-15') },
  ];
  test('traz as erradas, todas as novas e só depois a acertada há mais tempo', () => {
    const ids = quiz.pickQuestions(bank, history, 10).map((q) => q.id).sort();
    expect(ids).toEqual(['q0', 'q1', 'q10', 'q11', 'q2', 'q3', 'q4', 'q7', 'q8', 'q9']);
  });
  test('sem histórico, 10 perguntas diferentes', () => {
    expect(new Set(quiz.pickQuestions(bank, [], 10).map((q) => q.id)).size).toBe(10);
  });
});

describe('rodada', () => {
  test('níveis acima do liberado ficam trancados', async () => {
    await expect(quiz.start(ANA, 2, { now: T0 })).rejects.toThrow('Acerte 8 de 10');
    await expect(quiz.start(ANA, 9, { now: T0 })).rejects.toThrow('Nível inválido');
  });

  test('a pergunta chega sem a resposta, com 4 opções e o tempo do nível', async () => {
    const view = await quiz.start(ANA, 1, { now: T0 });
    expect(Object.keys(view).sort()).toEqual(['correct', 'duelId', 'index', 'level', 'options', 'remainingMs', 'roundId', 'seconds', 'text', 'total'].sort());
    expect(view.duelId).toBeNull();
    expect(view.options).toHaveLength(4);
    expect(view.seconds).toBe(20);
    expect(view.total).toBe(10);
  });

  test('acerto vale o número do nível e mostra o versículo', async () => {
    const view = await quiz.start(ANA, 1, { now: T0 });
    const r = await quiz.answer(ANA, view.roundId, rightChoice(view.roundId), { now: at(5) });
    expect(r).toMatchObject({ ok: true, timeout: false, gained: 1, index: 0, finished: false });
    expect(r.verse.text.length).toBeGreaterThan(5);
    expect(db.events).toEqual([expect.objectContaining({ action: 'quiz', points: 1, congregationId: 'g1' })]);
  });

  test('erro mostra qual era a certa e não dá ponto', async () => {
    const view = await quiz.start(ANA, 1, { now: T0 });
    const right = rightChoice(view.roundId);
    const r = await quiz.answer(ANA, view.roundId, (right + 1) % 4, { now: at(5) });
    expect(r).toMatchObject({ ok: false, correctChoice: right, gained: 0 });
    expect(db.events).toHaveLength(0);
    expect(db.answers[0]).toMatchObject({ wrong: 1, lastOk: false });
  });

  test('pedir a pergunta de novo não reinicia o relógio', async () => {
    const view = await quiz.start(ANA, 1, { now: T0 });
    const again = await quiz.next(ANA, view.roundId, { now: at(8) });
    expect(again.remainingMs).toBe(12000);
  });

  test('passou do tempo (mais a folga da internet): conta como erro', async () => {
    const view = await quiz.start(ANA, 1, { now: T0 });
    const r = await quiz.answer(ANA, view.roundId, rightChoice(view.roundId), { now: at(23) });
    expect(r).toMatchObject({ ok: false, timeout: true, gained: 0 });
  });

  test('dois toques ao mesmo tempo: só uma resposta conta', async () => {
    const view = await quiz.start(ANA, 1, { now: T0 });
    const c = rightChoice(view.roundId);
    const both = await Promise.allSettled([quiz.answer(ANA, view.roundId, c, { now: at(3) }), quiz.answer(ANA, view.roundId, c, { now: at(3) })]);
    expect(both.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(db.events).toHaveLength(1);
  });

  test('8 de 10 libera o próximo nível', async () => {
    const last = await play(ANA, 1, 8);
    expect(last.summary).toMatchObject({ correct: 8, passed: true, points: 8, unlockedNext: { level: 2, name: 'Intermediário' } });
    const s = await quiz.status(ANA, { now: at(200) });
    expect(s.unlocked).toBe(2);
    expect(s.levels[0]).toMatchObject({ passed: true, best: 8 });
    expect(s.levels[1]).toMatchObject({ unlocked: true, passed: false, best: null });
  });

  test('7 de 10 não libera', async () => {
    const last = await play(ANA, 1, 7);
    expect(last.summary).toMatchObject({ correct: 7, passed: false, unlockedNext: null });
    expect((await quiz.status(ANA, { now: at(200) })).unlocked).toBe(1);
  });

  test('no máximo 20 pontos de quiz por dia; depois continua jogando sem pontos', async () => {
    for (let level = 1; level <= 4; level += 1) db.rounds.push({ id: `old${level}`, userId: 'ana', level, passed: true, correct: 9, finishedAt: T0, items: '[]' });
    const last = await play(ANA, 5, 10);
    expect(last.summary).toMatchObject({ points: 20, pointsToday: 20, maxToday: 20, completedAll: true });
    expect(db.events.map((e) => e.points)).toEqual([5, 5, 5, 5]);
  });

  test('rodada nova fecha a anterior deixada pela metade', async () => {
    const a = await quiz.start(ANA, 1, { now: T0 });
    await quiz.start(ANA, 1, { now: at(30) });
    await expect(quiz.next(ANA, a.roundId, { now: at(31) })).rejects.toThrow('já terminou');
  });

  test('quem está sem igreja joga e avança, mas não pontua no placar', async () => {
    const TEO = { id: 'teo', churchId: null };
    const last = await play(TEO, 1, 9);
    expect(last.summary).toMatchObject({ correct: 9, passed: true, points: 0 });
    expect(db.events).toHaveLength(0);
  });

  test('ninguém mexe na rodada de outra pessoa', async () => {
    const view = await quiz.start(ANA, 1, { now: T0 });
    await expect(quiz.answer({ id: 'teo' }, view.roundId, 0, { now: at(2) })).rejects.toThrow('Rodada não encontrada');
  });
});

describe('pontos variáveis', () => {
  test('o quiz aceita de 1 a 5; as outras ações ignoram o valor pedido', async () => {
    expect((await points.award({ userId: 'ana', action: 'quiz', refId: 'x1', points: 99, now: T0 })).points).toBe(5);
    expect((await points.award({ userId: 'ana', action: 'quiz', refId: 'x2', points: 0, now: T0 })).points).toBe(1);
    expect((await points.award({ userId: 'ana', action: 'pergunta', refId: 'p1', points: 50, now: T0 })).points).toBe(3);
  });
});
