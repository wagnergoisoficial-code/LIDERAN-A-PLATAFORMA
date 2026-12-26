// Administrador: "Excluir conta" (apaga a pessoa e tudo dela, sem volta)
jest.mock('../src/config/database', () => {
  const tables = {
    user: [], church: [], moderationAction: [], leaderVerification: [], group: [],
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
    count: jest.fn(async ({ where } = {}) => tables[name].filter((r) => match(r, where)).length),
    delete: jest.fn(async ({ where }) => { const i = tables[name].findIndex((r) => match(r, where)); const [r] = tables[name].splice(i, 1); return r; }),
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
const del = (id, body = { confirm: 'EXCLUIR' }, who = 'admin') => request(app).delete(`/api/admin/users/${id}`).set(as(who)).send(body);

beforeEach(() => {
  Object.values(tables).forEach((t) => { t.length = 0; });
  tables.church.push({ id: 'c1', name: 'UMADBRÁS-CT', leaderID: 'wagner' });
  tables.user.push(
    person('admin', { role: 'admin' }), person('wagner', { churchId: 'c1' }),
    person('kel2', { name: 'Keli', email: 'keli@t.com' }), person('ana', { role: 'member', churchId: 'c1' }), person('lider-grupo', { role: 'member', churchId: 'c1' }),
  );
  tables.group.push({ id: 'g1', leaderId: 'lider-grupo' });
});

test('o administrador exclui a conta duplicada e fica registado, sem o e-mail inteiro', async () => {
  const res = await del('kel2', { confirm: 'excluir', reason: 'Conta duplicada' });
  expect(res.status).toBe(200);
  expect(res.body.message).toBe('A conta de Keli foi excluída');
  expect(tables.user.find((u) => u.id === 'kel2')).toBeUndefined();
  expect(tables.moderationAction[0]).toMatchObject({ action: 'delete_account', userId: 'kel2', actorId: 'admin', churchId: null });
  expect(tables.moderationAction[0].reason).toBe('Conta excluída: Keli (k***@t.com). Motivo: Conta duplicada');
});

test('sem digitar EXCLUIR, nada acontece', async () => {
  const res = await del('kel2', { confirm: 'sim' });
  expect(res.status).toBe(400);
  expect(tables.user.find((u) => u.id === 'kel2')).toBeDefined();
});

test('não exclui quem lidera comunidade ou grupo, nem o administrador', async () => {
  expect((await del('wagner')).status).toBe(400);
  expect((await del('lider-grupo')).status).toBe(400);
  expect((await del('admin')).status).toBe(403);
  expect(tables.user).toHaveLength(5);
  expect(tables.moderationAction).toHaveLength(0);
});

test('só o administrador pode excluir', async () => {
  const res = await del('kel2', { confirm: 'EXCLUIR' }, 'wagner');
  expect(res.status).toBe(403);
  expect(tables.user.find((u) => u.id === 'kel2')).toBeDefined();
});
