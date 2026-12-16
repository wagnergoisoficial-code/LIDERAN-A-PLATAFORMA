// Administrador: "Passar para jovem da comunidade" (conta de líder criada por engano)
jest.mock('../src/config/database', () => {
  const tables = {
    user: [], church: [], moderationAction: [], leaderVerification: [],
  };
  const match = (row, where = {}) => Object.entries(where).every(([k, v]) => (v && typeof v === 'object' && 'in' in v ? v.in.includes(row[k]) : row[k] === v));
  const pick = (row, select) => (row && select ? Object.fromEntries(Object.keys(select).filter((k) => k in row || select[k] === true).map((k) => [k, k === 'church' ? null : row[k] ?? null])) : row && { ...row });
  const model = (name) => ({
    findUnique: jest.fn(async ({ where, select }) => pick(tables[name].find((r) => match(r, where)), select)),
    findFirst: jest.fn(async ({ where, select }) => pick(tables[name].find((r) => match(r, where)), select)),
    findMany: jest.fn(async ({ where } = {}) => tables[name].filter((r) => match(r, where))),
    update: jest.fn(async ({ where, data, select }) => { const r = tables[name].find((x) => match(x, where)); Object.assign(r, data); return pick(r, select); }),
    updateMany: jest.fn(async ({ where, data }) => { const rows = tables[name].filter((x) => match(x, where)); rows.forEach((r) => Object.assign(r, data)); return { count: rows.length }; }),
    create: jest.fn(async ({ data }) => { tables[name].push({ id: `${name}${tables[name].length}`, ...data }); return data; }),
  });
  const prisma = { tables, $transaction: jest.fn(async (ops) => Promise.all(ops)) };
  Object.keys(tables).forEach((n) => { prisma[n] = model(n); });
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/shared/utils/notifier', () => ({ notifyUser: jest.fn(async () => {}), notifyUsers: jest.fn(async () => {}), notifyChurch: jest.fn(async () => {}), preview: (t) => t }));

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const config = require('../src/config/environment');
const { getPrismaClient } = require('../src/config/database');
const { notifyUser } = require('../src/shared/utils/notifier');
const errorMiddleware = require('../src/shared/middlewares/error.middleware');

const { tables } = getPrismaClient();
const app = express();
app.use(express.json());
app.use('/api/admin', require('../src/routes/admin.routes'));
app.use(errorMiddleware);
const as = (id) => ({ Authorization: `Bearer ${jwt.sign({ id }, config.jwt.secret)}` });
const person = (id, extra = {}) => ({ id, name: id, email: `${id}@t.com`, role: 'leader', status: 'active', churchId: null, cargo: null, leaderVerifiedAt: null, birthDate: new Date('2001-03-10'), ...extra });
const move = (id, churchId = 'c1', who = 'admin') => request(app).post(`/api/admin/users/${id}/moderation`).set(as(who)).send({ action: 'make_member', churchId });

beforeEach(() => {
  Object.values(tables).forEach((t) => { t.length = 0; });
  tables.church.push({ id: 'c1', name: 'UMADBRÁS-CT', leaderID: 'wagner' }, { id: 'c2', name: 'Outra', leaderID: 'lider2' });
  tables.user.push(
    person('admin', { role: 'admin' }), person('wagner', { churchId: 'c1' }), person('lider2', { churchId: 'c2' }),
    person('clara'), person('menor', { birthDate: new Date('2012-05-01') }), person('ana', { role: 'member', churchId: 'c1' }),
  );
  tables.leaderVerification.push({ id: 'v1', userId: 'clara', status: 'pending' });
  notifyUser.mockClear();
});

test('a conta de líder sem comunidade vira jovem da comunidade, com aviso e registro', async () => {
  const res = await move('clara');
  expect(res.status).toBe(200);
  expect(tables.user.find((u) => u.id === 'clara')).toMatchObject({ role: 'member', churchId: 'c1', cargo: null, leaderVerifiedAt: null });
  expect(tables.leaderVerification[0]).toMatchObject({ status: 'rejected', reason: 'A conta passou a jovem da comunidade' });
  expect(tables.moderationAction[0]).toMatchObject({ action: 'make_member', churchId: 'c1', userId: 'clara', actorId: 'admin' });
  expect(notifyUser).toHaveBeenCalledWith('clara', expect.objectContaining({ title: 'Você agora faz parte da UMADBRÁS-CT' }));
});

test('não mexe em quem lidera, já está numa comunidade, é menor ou sem comunidade escolhida', async () => {
  tables.user.find((u) => u.id === 'lider2').churchId = null;
  expect((await move('lider2')).body.message).toMatch('lidera uma comunidade');
  expect((await move('ana')).body.message).toMatch('já faz parte de uma comunidade');
  expect((await move('menor')).body.message).toMatch('Menor de 18 anos');
  expect((await move('clara', 'nao-existe')).body.message).toMatch('Escolha a comunidade');
  expect(tables.user.find((u) => u.id === 'menor').role).toBe('leader');
});

test('só o administrador', async () => {
  expect((await move('clara', 'c1', 'wagner')).status).toBe(403);
  expect(tables.user.find((u) => u.id === 'clara').role).toBe('leader');
});
