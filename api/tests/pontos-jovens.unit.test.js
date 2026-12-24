// Pontos de cada jovem: só a liderança e a secretaria veem; cada jovem com o mês, o dia e a igreja.
jest.mock('../src/config/database', () => {
  const db = { users: [], events: [] };
  const inMonth = (e, w) => (typeof w.day === 'string' ? e.day === w.day : e.day >= w.day.gte && e.day < w.day.lt);
  const match = (e, w) => (!w.churchId || e.churchId === w.churchId) && (!w.userId || e.userId === w.userId) && (!w.day || inMonth(e, w));
  return {
    getPrismaClient: () => ({
      db,
      church: { findUnique: async () => ({ id: 'c1', leaderID: 'lider' }) },
      user: {
        findMany: async ({ where }) => db.users.filter((u) => u.churchId === where.churchId && u.status === 'active' && where.role.in.includes(u.role))
          .map((u) => ({ ...u, congregation: u.cong ? { name: u.cong } : null })),
        findFirst: async ({ where }) => { const u = db.users.find((x) => x.id === where.id && x.churchId === where.churchId); return u ? { ...u, congregation: u.cong ? { name: u.cong } : null } : null; },
      },
      pointEvent: {
        groupBy: async ({ by, where, _sum, _max, _count }) => {
          const groups = {};
          db.events.filter((e) => match(e, where)).forEach((e) => { const k = e[by[0]]; (groups[k] = groups[k] || []).push(e); });
          return Object.entries(groups).map(([k, list]) => ({
            [by[0]]: k,
            ...(_sum && { _sum: { points: list.reduce((n, e) => n + e.points, 0) } }),
            ...(_max && { _max: { createdAt: list.map((e) => e.createdAt).sort().pop() } }),
            ...(_count && { _count: { _all: list.length } }),
          }));
        },
        findMany: async ({ where, take }) => db.events.filter((e) => match(e, where)).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, take),
      },
    }),
  };
});

const { getPrismaClient } = require('../src/config/database');
const points = require('../src/modules/points/points.service');

const db = getPrismaClient().db;
const NOW = new Date(Date.UTC(2026, 11, 24, 18, 0)); // 24/12 às 13h em Connecticut
const LIDER = { id: 'lider', churchId: 'c1', role: 'leader', cargos: [] };

beforeEach(() => {
  db.users.length = 0; db.events.length = 0;
  db.users.push(
    { id: 'ana', name: 'Ana', churchId: 'c1', status: 'active', role: 'member', cong: 'UMADBRÁS Sede' },
    { id: 'bia', name: 'Bia', churchId: 'c1', status: 'active', role: 'member', cong: null },
    { id: 'caio', name: 'Caio', churchId: 'c1', status: 'active', role: 'member', cong: 'UMADBRÁS Waterbury' },
    { id: 'pai', name: 'Pai', churchId: 'c1', status: 'active', role: 'guardian', cong: null },
  );
  db.events.push(
    { userId: 'ana', churchId: 'c1', action: 'curtida', points: 1, day: '2026-12-24', createdAt: '2026-12-24T15:00:00Z', congregationId: 'sede' },
    { userId: 'ana', churchId: 'c1', action: 'desafio', points: 30, day: '2026-12-24', createdAt: '2026-12-24T16:00:00Z', congregationId: 'sede' },
    { userId: 'ana', churchId: 'c1', action: 'presenca', points: 10, day: '2026-12-20', createdAt: '2026-12-20T15:00:00Z', congregationId: 'sede' },
    { userId: 'bia', churchId: 'c1', action: 'story', points: 2, day: '2026-12-23', createdAt: '2026-12-23T15:00:00Z', congregationId: null },
    { userId: 'caio', churchId: 'c1', action: 'presenca', points: 10, day: '2026-11-30', createdAt: '2026-11-30T15:00:00Z', congregationId: 'wtb' },
  );
});

test('a lista: cada jovem com os pontos do mês e de hoje, a igreja e sem pais', async () => {
  const data = await points.members(LIDER, { now: NOW });
  expect(data.month).toBe('2026-12');
  expect(data.members.map((m) => [m.name, m.month, m.today, m.congregation])).toEqual([
    ['Ana', 41, 31, 'UMADBRÁS Sede'],
    ['Bia', 2, 0, null],
    ['Caio', 0, 0, 'UMADBRÁS Waterbury'],
  ]);
});

test('um jovem: de onde vieram os pontos e se contaram para a igreja', async () => {
  const ana = await points.memberDetail(LIDER, 'ana', { now: NOW });
  expect(ana.total).toBe(41);
  expect(ana.byAction.map((a) => [a.action, a.points, a.times])).toEqual([['desafio', 30, 1], ['presenca', 10, 1], ['curtida', 1, 1]]);
  expect(ana.recent[0]).toEqual(expect.objectContaining({ points: 30, counted: true }));
  const bia = await points.memberDetail(LIDER, 'bia', { now: NOW });
  expect(bia.recent[0].counted).toBe(false);
});

test('jovem sem cargo não vê os pontos dos outros', async () => {
  await expect(points.members({ id: 'ana', churchId: 'c1', role: 'member', cargos: [] }, { now: NOW })).rejects.toThrow('Só a liderança e a secretaria');
});
