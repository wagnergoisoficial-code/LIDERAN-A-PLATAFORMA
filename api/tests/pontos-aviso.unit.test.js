// Aviso "+3 pontos": o total do mês e as últimas ações de quem vê
jest.mock('../src/config/database', () => {
  const events = [];
  const inMonth = (e, where) => e.userId === where.userId && e.day >= where.day.gte && e.day < where.day.lt;
  const prisma = {
    events,
    pointEvent: {
      aggregate: jest.fn(async ({ where }) => ({ _sum: { points: events.filter((e) => inMonth(e, where)).reduce((s, e) => s + e.points, 0) || null } })),
      findMany: jest.fn(async ({ where, take }) => events.filter((e) => inMonth(e, where)).sort((a, b) => b.createdAt - a.createdAt).slice(0, take)),
    },
    user: { findUnique: jest.fn(async () => ({ congregation: { name: 'UMADBRÁS Waterbury' } })) },
  };
  return { getPrismaClient: () => prisma };
});
const { getPrismaClient } = require('../src/config/database');
const points = require('../src/modules/points/points.service');

test('soma só o mês atual de quem vê e diz o nome de cada ação', async () => {
  const { events } = getPrismaClient();
  const now = new Date('2026-12-18T16:00:00Z');
  events.push(
    { userId: 'marisa', action: 'publicacao', points: 3, day: '2026-12-18', createdAt: new Date('2026-12-18T15:00:00Z') },
    { userId: 'marisa', action: 'pergunta', points: 3, day: '2026-12-17', createdAt: new Date('2026-12-17T15:00:00Z') },
    { userId: 'marisa', action: 'biblia', points: 2, day: '2026-11-30', createdAt: new Date('2026-11-30T15:00:00Z') },
    { userId: 'outro', action: 'presenca', points: 10, day: '2026-12-18', createdAt: new Date('2026-12-18T15:00:00Z') },
  );
  const me = await points.me({ id: 'marisa', churchId: 'c1' }, { now });
  expect(me).toMatchObject({ month: '2026-12', total: 6, congregation: 'UMADBRÁS Waterbury' });
  expect(me.recent.map((r) => r.label)).toEqual(['Publicar no feed', 'Responder a pergunta do dia']);
  expect(await points.me({ id: 'x', churchId: null }, { now })).toMatchObject({ total: 0, recent: [] });
});
