// Visitantes: o visitante diz o nome e quem convidou; só a confirmação da secretaria dá os 50 pontos
jest.mock('../src/config/database', () => {
  const db = { visitors: [], users: [{ id: 'joao', name: 'João', churchId: 'c1' }, { id: 'ana', name: 'Ana', churchId: 'c1' }, { id: 'sec', churchId: 'c1', cargo: 'secretario', status: 'active' }], calls: [{ id: 'r1', date: new Date('2026-12-11T00:00:00Z'), title: 'Culto', churchId: 'c1', congregationId: null }] };
  const pick = (v) => ({ ...v, invitedBy: v.invitedById ? { id: v.invitedById, name: db.users.find((u) => u.id === v.invitedById)?.name } : null, rollCall: db.calls.find((c) => c.id === v.rollCallId) });
  const prisma = {
    db,
    visitor: {
      findFirst: async ({ where }) => { const v = db.visitors.find((x) => (where.id ? x.id === where.id : true) && (where.rollCallId ? x.rollCallId === where.rollCallId : true) && (where.name ? x.name === where.name : true) && (where.churchId ? x.churchId === where.churchId : true)); return v ? pick(v) : null; },
      findMany: async () => db.visitors.map(pick),
      create: async ({ data }) => { const v = { id: `v${db.visitors.length + 1}`, status: 'pending', invitedById: null, ...data }; db.visitors.push(v); return v; },
      update: async ({ where, data }) => pick(Object.assign(db.visitors.find((x) => x.id === where.id), data)),
    },
    user: {
      findMany: async () => db.users.filter((u) => u.cargo === 'secretario').map((u) => ({ id: u.id })),
      findFirst: async ({ where }) => db.users.find((u) => u.id === where.id && u.churchId === where.churchId) || null,
    },
    rollCall: { findFirst: async ({ where }) => db.calls.find((c) => c.id === where.id && c.churchId === where.churchId) || null },
  };
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/modules/congregations/congregation.service', () => ({
  attendanceScope: async (user) => {
    if (user.cargo !== 'secretario') { const e = new Error('A chamada é só para a secretaria'); e.statusCode = 403; throw e; }
    return { church: { id: 'c1' }, congregationId: null };
  },
}));
const awards = [];
jest.mock('../src/modules/points/points.service', () => ({
  award: jest.fn(async (a) => { awards.push(a); return { points: 50, congregation: 'UMADBRÁS Sede' }; }),
  revoke: jest.fn(async () => {}),
}));
jest.mock('../src/shared/utils/notifier', () => ({ notifyUser: jest.fn(async () => {}), notifyUsers: jest.fn(async () => {}) }));

const { getPrismaClient } = require('../src/config/database');
const points = require('../src/modules/points/points.service');
const { notifyUsers, notifyUser } = require('../src/shared/utils/notifier');
const v = require('../src/modules/congregations/visitor.service');

const db = getPrismaClient().db;
const call = db.calls[0];
const sec = { id: 'sec', churchId: 'c1', cargo: 'secretario' };
const jovem = { id: 'ana', churchId: 'c1', cargo: null };

beforeEach(() => { db.visitors = []; awards.length = 0; points.revoke.mockClear(); });

test('o visitante registra-se: fica por confirmar, a secretaria é avisada e ninguém ganha pontos ainda', async () => {
  const r = await v.registerFromQr(call, { name: '  Maria   Clara ', invitedBy: 'João' });
  expect(r).toMatchObject({ name: 'Maria Clara', repeated: false });
  expect(db.visitors[0]).toMatchObject({ status: 'pending', invitedByText: 'João', rollCallId: 'r1' });
  expect(notifyUsers).toHaveBeenCalledWith(['sec'], expect.objectContaining({ title: 'Visitante no culto: Maria Clara' }));
  expect(awards).toHaveLength(0);
  // O mesmo nome na mesma chamada não se repete
  expect((await v.registerFromQr(call, { name: 'Maria Clara' })).repeated).toBe(true);
  expect(db.visitors).toHaveLength(1);
  await expect(v.registerFromQr(call, { name: 'M' })).rejects.toThrow('Escreva o seu nome');
});

test('a secretaria confirma e escolhe quem convidou: 50 pontos no dia do culto e aviso para quem convidou', async () => {
  const { id } = await v.registerFromQr(call, { name: 'Pedro', invitedBy: 'joao' });
  const done = await v.confirm(sec, id, { invitedById: 'joao' });
  expect(done).toMatchObject({ status: 'confirmed', points: 50 });
  expect(awards[0]).toEqual({ userId: 'joao', action: 'visitante', refId: id, day: '2026-12-11' });
  expect(notifyUser).toHaveBeenCalledWith('joao', expect.objectContaining({ title: 'Pedro foi ao culto por você: +50 pontos' }));
});

test('trocar quem convidou tira os pontos do anterior; recusar também tira', async () => {
  const { id } = await v.registerFromQr(call, { name: 'Lucas' });
  await v.confirm(sec, id, { invitedById: 'joao' });
  await v.confirm(sec, id, { invitedById: 'ana' });
  expect(points.revoke).toHaveBeenCalledWith({ userId: 'joao', action: 'visitante', refId: id });
  await v.reject(sec, id);
  expect(points.revoke).toHaveBeenLastCalledWith({ userId: 'ana', action: 'visitante', refId: id });
  expect(db.visitors[0].status).toBe('rejected');
});

test('sem quem convidou, confirma sem pontos; quem convidou tem de ser da comunidade', async () => {
  const { id } = await v.registerFromQr(call, { name: 'Rita' });
  expect((await v.confirm(sec, id, {})).points).toBe(0);
  await expect(v.confirm(sec, id, { invitedById: 'outro' })).rejects.toThrow('Escolha quem convidou');
});

test('só a secretaria confirma; a secretaria também pode acrescentar à mão', async () => {
  const { id } = await v.registerFromQr(call, { name: 'Tiago' });
  await expect(v.confirm(jovem, id, { invitedById: 'ana' })).rejects.toThrow('secretaria');
  const manual = await v.addManually(sec, 'r1', { name: 'Débora', invitedById: 'ana' });
  expect(manual).toMatchObject({ status: 'confirmed', points: 50 });
});
