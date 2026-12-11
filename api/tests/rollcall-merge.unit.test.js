// Corrigir a chamada com o QR aberto: só sai quem a secretaria desmarcou; quem marcou pelo QR fica
jest.mock('../src/config/database', () => {
  const db = { presences: [], users: ['ana', 'bia', 'caio', 'duda'].map((id) => ({ id, churchId: 'c1' })) };
  const tx = {
    rollCall: {
      updateMany: async () => ({ count: 1 }),
      findUnique: async () => ({ id: 'r1', date: new Date(), title: 'Culto', createdById: 'sec', congregationId: null, present: db.presences.map((p) => ({ userId: p.userId })) }),
    },
    rollCallPresence: {
      deleteMany: async ({ where }) => { db.presences = db.presences.filter((p) => !(where.userId ? where.userId.in.includes(p.userId) : true)); },
      findMany: async () => db.presences.map((p) => ({ userId: p.userId })),
      createMany: async ({ data }) => { db.presences.push(...data); },
    },
  };
  const prisma = {
    db,
    rollCallPresence: { findMany: async () => db.presences.map((p) => ({ userId: p.userId })) },
    user: { findMany: async ({ where }) => db.users.filter((u) => where.id.in.includes(u.id)).map((u) => ({ id: u.id })) },
    $transaction: async (fn) => fn(tx),
  };
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/modules/points/points.service', () => ({ award: jest.fn(async () => null), revoke: jest.fn(async () => {}) }));
jest.mock('../src/modules/congregations/congregation.service', () => ({
  attendanceScope: async () => ({ church: { id: 'c1' }, congregationId: null }),
}));

const { getPrismaClient } = require('../src/config/database');
const service = require('../src/modules/panels/panel.service');

const db = getPrismaClient().db;
const sec = { id: 'sec', churchId: 'c1' };

test('quem marcou pelo QR durante a correção continua na chamada', async () => {
  // A secretaria abriu a correção com Ana e Bia; entretanto o Caio marcou pelo QR
  db.presences = [{ rollCallId: 'r1', userId: 'ana' }, { rollCallId: 'r1', userId: 'bia' }, { rollCallId: 'r1', userId: 'caio' }];
  // Ela desmarcou a Bia e marcou a Duda
  const saved = await service.saveRollCall(sec, { date: '2026-12-11', title: 'Culto', presentIds: ['ana', 'duda'], baseIds: ['ana', 'bia'] }, 'r1');
  expect(saved.presentIds.sort()).toEqual(['ana', 'caio', 'duda']);
});

test('sem a lista de base (versão antiga da tela), a correção substitui como antes', async () => {
  db.presences = [{ rollCallId: 'r1', userId: 'ana' }, { rollCallId: 'r1', userId: 'caio' }];
  const saved = await service.saveRollCall(sec, { date: '2026-12-11', title: 'Culto', presentIds: ['bia'] }, 'r1');
  expect(saved.presentIds).toEqual(['bia']);
});
