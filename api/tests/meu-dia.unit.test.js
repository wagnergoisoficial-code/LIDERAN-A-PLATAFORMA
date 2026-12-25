// Meu dia: cada jovem vê o que fez e o que faltou; às 21h30 quem pontuou recebe o resumo (uma vez só).
jest.mock('../src/config/database', () => {
  const db = { events: [], users: [], challenges: [], notifications: [] };
  const inDay = (e, w) => (typeof w.day === 'string' ? e.day === w.day : e.day >= w.day.gte && e.day < w.day.lt);
  const match = (e, w) => (!w.userId || e.userId === w.userId) && (!w.churchId || e.churchId === w.churchId) && (!w.day || inDay(e, w));
  return {
    getPrismaClient: () => ({
      db,
      pointEvent: {
        findMany: async ({ where }) => db.events.filter((e) => match(e, where)),
        aggregate: async ({ where }) => ({ _sum: { points: db.events.filter((e) => match(e, where)).reduce((n, e) => n + e.points, 0) } }),
        groupBy: async ({ where }) => {
          const g = {};
          db.events.filter((e) => match(e, where)).forEach((e) => { g[e.userId] = (g[e.userId] || 0) + e.points; });
          return Object.entries(g).map(([userId, p]) => ({ userId, _sum: { points: p } }));
        },
      },
      church: { findMany: async () => [{ id: 'c1' }] },
      user: { findMany: async ({ where }) => db.users.filter((u) => where.id.in.includes(u.id) && u.status === 'active' && where.role.in.includes(u.role)).map((u) => ({ id: u.id })) },
      dailyChallenge: {
        updateMany: async ({ where, data }) => {
          const row = db.challenges.find((c) => c.id === where.id && !c.summaryAt);
          if (!row) return { count: 0 };
          Object.assign(row, data); return { count: 1 };
        },
      },
      notification: { createMany: async ({ data }) => { db.notifications.push(...data); return { count: data.length }; } },
    }),
  };
});
jest.mock('../src/modules/engage/challenge.service', () => {
  const real = jest.requireActual('../src/modules/engage/challenge.service');
  const { getPrismaClient } = require('../src/config/database');
  return { ...real, ensureChallenge: async (churchId, day) => {
    const db = getPrismaClient().db;
    let row = db.challenges.find((c) => c.churchId === churchId && c.day === day);
    if (!row) { row = { id: `ch-${day}`, churchId, day, summaryAt: null }; db.challenges.push(row); }
    return row;
  } };
});
jest.mock('../src/modules/push/push.service', () => {
  const sent = [];
  return { __sent: sent, sendToUsers: async (ids, p) => { sent.push({ ids, ...p }); return { sent: ids.length }; }, urlFor: (t, id) => `${t}:${id}` };
});

const { getPrismaClient } = require('../src/config/database');
const push = require('../src/modules/push/push.service');
const day = require('../src/modules/points/day.service');

const db = getPrismaClient().db;
const AT = (h, m) => new Date(Date.UTC(2026, 11, 25, h + 5, m)); // 25/12 em Connecticut (inverno, UTC-5)

beforeEach(() => {
  db.events.length = 0; db.users.length = 0; db.challenges.length = 0; db.notifications.length = 0; push.__sent.length = 0;
  db.users.push({ id: 'ana', status: 'active', role: 'member' }, { id: 'bia', status: 'active', role: 'member' }, { id: 'pai', status: 'active', role: 'guardian' });
  const ev = (userId, action, points, d = '2026-12-25') => db.events.push({ userId, churchId: 'c1', action, points, day: d });
  ev('ana', 'desafio', 30); ev('ana', 'biblia', 2); ev('ana', 'biblia', 2); ev('ana', 'comentario', 1); ev('ana', 'presenca', 10);
  ev('ana', 'story', 2, '2026-12-24');
});

test('o dia: o que fez (com pontos), o que faltou e o que só conta quando acontece', async () => {
  const s = await day.summaryOf('ana', '2026-12-25');
  expect(s.total).toBe(45);
  expect(s.done.map((d) => [d.key, d.times, d.points])).toEqual([['desafio', 1, 30], ['biblia', 2, 4], ['interacao', 1, 1], ['presenca', 1, 10]]);
  expect(s.missing.map((m) => m.key)).toEqual(['pergunta', 'publicacao', 'curtida', 'story', 'missao', 'quiz']);
  expect(s.missing.find((m) => m.key === 'quiz').max).toBe(20);
  expect(day.messageOf(s)).toEqual({ title: '🏁 Seu dia na Fourux: +45 pontos', body: 'Fez: desafio, Bíblia, comentar. Faltou: pergunta do dia, publicar, curtir, story, missão, quiz.' });
});

test('Meu dia: só os últimos 7 dias, e o total do mês junto', async () => {
  const now = AT(14, 0);
  const d = await day.myDay({ id: 'ana' }, '2026-12-24', now);
  expect([d.total, d.isToday, d.monthTotal]).toEqual([2, false, 47]);
  await expect(day.myDay({ id: 'ana' }, '2026-12-10', now)).rejects.toThrow('últimos 7 dias');
  await expect(day.myDay({ id: 'ana' }, '2026-12-26', now)).rejects.toThrow('últimos 7 dias');
});

test('resumo às 21h30: só quem pontuou recebe, no celular, e uma vez só', async () => {
  expect(await day.summaryTick(AT(21, 25))).toBe(0);
  expect(await day.summaryTick(AT(21, 30))).toBe(1);
  expect(push.__sent).toEqual([expect.objectContaining({ ids: ['ana'], title: '🏁 Seu dia na Fourux: +45 pontos', url: 'meu_dia:2026-12-25' })]);
  expect(db.notifications).toEqual([expect.objectContaining({ userId: 'ana', type: 'points_day', linkType: 'meu_dia', linkId: '2026-12-25' })]);
  expect(await day.summaryTick(AT(21, 35))).toBe(0);
});
