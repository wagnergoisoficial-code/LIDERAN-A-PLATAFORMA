// Pontos do campeonato: cada ação soma para o jovem e para a igreja dele, com limite por dia, sem repetir,
// e o placar é do mês (dia de Connecticut)
jest.mock('../src/config/database', () => {
  const db = { users: [], events: [], congregations: [{ id: 'sede', name: 'UMADBRÁS Sede', churchId: 'c1' }, { id: 'wtb', name: 'UMADBRÁS Waterbury', churchId: 'c1' }, { id: 'chi', name: 'UMADBRÁS Chicopee', churchId: 'c1' }] };
  const inRange = (day, r) => (!r ? true : typeof r === 'string' ? day === r : day >= r.gte && day < r.lt);
  const match = (e, w) => (!w.userId || e.userId === w.userId) && (!w.churchId || e.churchId === w.churchId) && inRange(e.day, w.day)
    && (!w.action || (w.action.in ? w.action.in.includes(e.action) : e.action === w.action))
    && (!w.refId || e.refId === w.refId)
    && (w.congregationId === undefined || (w.congregationId === null ? e.congregationId === null : w.congregationId.not === null ? e.congregationId !== null : e.congregationId === w.congregationId));
  const prisma = {
    db,
    user: {
      findUnique: async ({ where }) => {
        const u = db.users.find((x) => x.id === where.id);
        return u ? { ...u, congregation: db.congregations.find((c) => c.id === u.congregationId) || null } : null;
      },
      findMany: async ({ where }) => db.users.filter((u) => where.id.in.includes(u.id)).map((u) => ({ id: u.id, name: u.name })),
    },
    congregation: { findMany: async ({ where }) => db.congregations.filter((c) => c.churchId === where.churchId) },
    pointEvent: {
      count: async ({ where }) => db.events.filter((e) => match(e, where)).length,
      create: async ({ data }) => {
        if (db.events.some((e) => e.userId === data.userId && e.action === data.action && e.refId === data.refId)) { const err = new Error('unique'); err.code = 'P2002'; throw err; }
        db.events.push({ ...data });
      },
      deleteMany: async ({ where }) => { db.events = db.events.filter((e) => !match(e, where)); },
      updateMany: async ({ where, data }) => { db.events.filter((e) => match(e, where)).forEach((e) => Object.assign(e, data)); },
      aggregate: async ({ where }) => ({ _sum: { points: db.events.filter((e) => match(e, where)).reduce((n, e) => n + e.points, 0) || null } }),
      groupBy: async ({ by, where, take }) => {
        const key = by[0]; const sums = {};
        db.events.filter((e) => match(e, where)).forEach((e) => { sums[e[key]] = (sums[e[key]] || 0) + e.points; });
        const rows = Object.entries(sums).map(([k, v]) => ({ [key]: k, _sum: { points: v } })).sort((a, b) => b._sum.points - a._sum.points);
        return take ? rows.slice(0, take) : rows;
      },
    },
  };
  return { getPrismaClient: () => prisma };
});

const { getPrismaClient } = require('../src/config/database');
const points = require('../src/modules/points/points.service');

const db = getPrismaClient().db;
// 11/12/2026 às 23h em Connecticut = 12/12 às 04h UTC: ainda é dia 11 lá
const LATE = new Date(Date.UTC(2026, 11, 12, 4, 0));

beforeEach(() => {
  db.events = [];
  db.users = [
    { id: 'ana', name: 'Ana', churchId: 'c1', congregationId: 'sede', status: 'active', role: 'member' },
    { id: 'bia', name: 'Bia', churchId: 'c1', congregationId: 'wtb', status: 'active', role: 'member' },
    { id: 'caio', name: 'Caio', churchId: 'c1', congregationId: null, status: 'active', role: 'member' },
  ];
});

test('o dia é o de Connecticut (23h ainda conta para hoje)', () => {
  expect(points.dayOf(LATE)).toBe('2026-12-11');
});

test('dá os pontos uma vez por coisa, para o jovem e a igreja dele', async () => {
  expect(await points.award({ userId: 'ana', action: 'presenca', refId: 'culto1', now: LATE })).toEqual({ points: 10, congregation: 'UMADBRÁS Sede' });
  expect(await points.award({ userId: 'ana', action: 'presenca', refId: 'culto1', now: LATE })).toBeNull();
  expect(db.events).toEqual([expect.objectContaining({ userId: 'ana', congregationId: 'sede', points: 10, day: '2026-12-11' })]);
});

test('limites por dia: 2 publicações, 5 comentários/orações juntos', async () => {
  for (let i = 0; i < 3; i++) await points.award({ userId: 'bia', action: 'publicacao', refId: `p${i}`, now: LATE });
  for (let i = 0; i < 4; i++) await points.award({ userId: 'bia', action: 'comentario', refId: `c${i}`, now: LATE });
  for (let i = 0; i < 3; i++) await points.award({ userId: 'bia', action: 'oracao', refId: `o${i}`, now: LATE });
  const by = (a) => db.events.filter((e) => e.action === a).length;
  expect(by('publicacao')).toBe(2);
  expect(by('comentario') + by('oracao')).toBe(5);
  // No dia seguinte volta a valer
  const next = new Date(LATE.getTime() + 24 * 3600 * 1000);
  expect(await points.award({ userId: 'bia', action: 'publicacao', refId: 'p9', now: next })).toMatchObject({ points: 3 });
});

test('apagar desfaz os pontos', async () => {
  await points.award({ userId: 'ana', action: 'publicacao', refId: 'p1', now: LATE });
  await points.revoke({ userId: 'ana', action: 'publicacao', refId: 'p1' });
  expect(db.events).toHaveLength(0);
});

test('sem igreja escolhida o ponto fica guardado; ao escolher, passa para a igreja', async () => {
  await points.award({ userId: 'caio', action: 'biblia', refId: 'JHN:3', now: LATE });
  let board = await points.scoreboard({ id: 'caio', churchId: 'c1' }, { now: LATE });
  expect(board.churches.every((c) => c.points === 0)).toBe(true);
  expect(board.myPoints).toBe(2);
  await points.claimForCongregation('caio', 'chi', LATE);
  board = await points.scoreboard({ id: 'caio', churchId: 'c1', congregationId: 'chi' }, { now: LATE });
  expect(board.churches[0]).toMatchObject({ name: 'UMADBRÁS Chicopee', points: 2 });
});

test('placar do mês: igrejas em ordem, 3 destaques e a campeã do mês passado', async () => {
  await points.award({ userId: 'ana', action: 'presenca', refId: 'c1', now: LATE });
  await points.award({ userId: 'bia', action: 'presenca', refId: 'c1', now: LATE });
  await points.award({ userId: 'bia', action: 'publicacao', refId: 'p1', now: LATE });
  await points.award({ userId: 'ana', action: 'presenca', refId: 'nov', day: '2026-11-20' });
  const board = await points.scoreboard({ id: 'ana', churchId: 'c1', congregationId: 'sede' }, { now: LATE });
  expect(board.month).toBe('2026-12');
  expect(board.churches.map((c) => [c.name, c.points])).toEqual([['UMADBRÁS Waterbury', 13], ['UMADBRÁS Sede', 10], ['UMADBRÁS Chicopee', 0]]);
  expect(board.myPoints).toBe(10);
  expect(board.top.map((t) => [t.name, t.points])).toEqual([['Bia', 13], ['Ana', 10]]);
  expect(board.lastChampion).toEqual({ name: 'UMADBRÁS Sede', points: 10, month: '2026-11' });
});

test('conta suspensa ou de responsável não pontua', async () => {
  db.users.push({ id: 'pai', churchId: 'c1', role: 'guardian', status: 'active' }, { id: 'sus', churchId: 'c1', role: 'member', status: 'suspended' });
  expect(await points.award({ userId: 'pai', action: 'voto', refId: 'x', now: LATE })).toBeNull();
  expect(await points.award({ userId: 'sus', action: 'voto', refId: 'x', now: LATE })).toBeNull();
});
