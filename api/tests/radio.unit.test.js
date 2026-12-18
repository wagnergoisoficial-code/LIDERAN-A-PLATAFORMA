// Rádio Fourux: ouvir, pedidos de oração e louvor (só o administrador vê) e o link da transmissão
jest.mock('../src/config/database', () => {
  const tables = { user: [], church: [], radioConfig: [], radioRequest: [] };
  let seq = 0;
  const ok = (row, where = {}) => Object.entries(where).every(([k, v]) => {
    if (v && typeof v === 'object' && !(v instanceof Date) && 'gte' in v) return row[k] >= v.gte;
    return row[k] === v;
  });
  const pick = (row, select) => (row && select ? Object.fromEntries(Object.keys(select).map((k) => [k, row[k] ?? null])) : row && { ...row });
  const model = (name) => ({
    findUnique: jest.fn(async ({ where, select }) => pick(tables[name].find((x) => ok(x, where)), select) || null),
    findMany: jest.fn(async ({ where = {}, include, take } = {}) => tables[name].filter((x) => ok(x, where))
      .sort((a, b) => b.createdAt - a.createdAt).slice(0, take || 999)
      .map((r) => (include?.user ? { ...r, user: { ...tables.user.find((u) => u.id === r.userId), church: tables.church.find((c) => c.id === r.churchId) || null } } : { ...r }))),
    count: jest.fn(async ({ where }) => tables[name].filter((x) => ok(x, where)).length),
    create: jest.fn(async ({ data }) => { const row = { id: `${name}${++seq}`, createdAt: new Date(), status: 'new', ...data }; tables[name].push(row); return { ...row }; }),
    update: jest.fn(async ({ where, data }) => { const r = tables[name].find((x) => ok(x, where)); Object.assign(r, data); return { ...r }; }),
    upsert: jest.fn(async ({ where, create, update }) => {
      const r = tables[name].find((x) => ok(x, where));
      if (r) { Object.assign(r, update); return { ...r }; }
      tables[name].push({ ...create }); return { ...create };
    }),
  });
  const prisma = { get tables() { return tables; } };
  Object.keys(tables).forEach((n) => { prisma[n] = model(n); });
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/shared/utils/notifier', () => ({ notifyUser: jest.fn(async () => {}), notifyUsers: jest.fn(async () => {}), notifyChurch: jest.fn(async () => {}), preview: (t) => t }));

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const config = require('../src/config/environment');
const { getPrismaClient } = require('../src/config/database');
const { notifyUsers } = require('../src/shared/utils/notifier');
const errorMiddleware = require('../src/shared/middlewares/error.middleware');

const db = getPrismaClient();
const app = express();
app.use(express.json());
app.use('/api/radio', require('../src/routes/radio.routes'));
app.use(errorMiddleware);
const as = (id) => ({ Authorization: `Bearer ${jwt.sign({ id }, config.jwt.secret)}` });
const person = (id, role = 'member', churchId = 'c1') => ({ id, name: id, email: `${id}@t.com`, role, status: 'active', churchId, birthDate: new Date('2004-03-10') });

beforeEach(() => {
  Object.keys(db.tables).forEach((k) => { db.tables[k].length = 0; });
  db.tables.user.push(person('joao'), person('lider', 'leader'), person('ana', 'member', 'c2'), person('admin', 'admin', null));
  db.tables.church.push({ id: 'c1', name: 'UMADBRÁS-CT' }, { id: 'c2', name: 'Outra' });
  notifyUsers.mockClear();
});

test('sem link a rádio fica desligada; o administrador cola o link https e ela liga para todos', async () => {
  expect((await request(app).get('/api/radio').set(as('joao'))).body.data).toMatchObject({ live: false, streamUrl: null });
  expect((await request(app).put('/api/radio/config').set(as('lider')).send({ streamUrl: 'https://stream.exemplo.com/live' })).status).toBe(403);
  expect((await request(app).put('/api/radio/config').set(as('admin')).send({ streamUrl: 'http://stream.exemplo.com/live' })).status).toBe(400);
  const ok = await request(app).put('/api/radio/config').set(as('admin')).send({ streamUrl: 'https://stream.exemplo.com/live' });
  expect(ok.body.data).toMatchObject({ live: true, streamUrl: 'https://stream.exemplo.com/live', name: 'Rádio Fourux' });
  expect((await request(app).get('/api/radio').set(as('ana'))).body.data.live).toBe(true);
  const off = await request(app).put('/api/radio/config').set(as('admin')).send({ streamUrl: '' });
  expect(off.body.data.live).toBe(false);
});

test('jovem pede oração e louvor; só o administrador recebe e vê, de todas as comunidades', async () => {
  const a = await request(app).post('/api/radio/requests').set(as('joao')).send({ kind: 'oracao', text: 'Orem pela minha avó', anonymous: true });
  expect(a.status).toBe(201);
  const b = await request(app).post('/api/radio/requests').set(as('ana')).send({ kind: 'louvor', text: 'Ao Único', dedication: 'Para a mocidade' });
  expect(b.status).toBe(201);
  expect(notifyUsers).toHaveBeenCalledWith(['admin'], expect.objectContaining({ type: 'radio_request', linkType: 'radio' }));

  expect((await request(app).get('/api/radio/requests').set(as('lider'))).status).toBe(403);
  expect((await request(app).get('/api/radio/requests').set(as('joao'))).status).toBe(403);
  const list = (await request(app).get('/api/radio/requests').set(as('admin'))).body.data;
  expect(list).toHaveLength(2);
  expect(list.find((r) => r.kind === 'oracao')).toMatchObject({ name: 'joao', church: 'UMADBRÁS-CT', anonymous: true, status: 'new' });
  expect(list.find((r) => r.kind === 'louvor')).toMatchObject({ church: 'Outra', dedication: 'Para a mocidade' });

  const id = list.find((r) => r.kind === 'oracao').id;
  expect((await request(app).patch(`/api/radio/requests/${id}`).set(as('admin')).send({ status: 'read' })).body.data.status).toBe('read');
  const mine = (await request(app).get('/api/radio/mine').set(as('joao'))).body.data;
  expect(mine).toEqual([expect.objectContaining({ kind: 'oracao', status: 'read' })]);
  expect((await request(app).get('/api/radio/mine').set(as('ana'))).body.data).toHaveLength(1);
});

test('pedido vazio, grande demais ou em excesso é recusado', async () => {
  expect((await request(app).post('/api/radio/requests').set(as('joao')).send({ kind: 'oracao', text: ' ' })).status).toBe(400);
  expect((await request(app).post('/api/radio/requests').set(as('joao')).send({ kind: 'louvor', text: 'x'.repeat(121) })).status).toBe(400);
  expect((await request(app).post('/api/radio/requests').set(as('joao')).send({ kind: 'outro', text: 'oi' })).status).toBe(400);
  for (let i = 0; i < 5; i += 1) {
    expect((await request(app).post('/api/radio/requests').set(as('joao')).send({ kind: 'louvor', text: `Louvor ${i}` })).status).toBe(201);
  }
  const sexto = await request(app).post('/api/radio/requests').set(as('joao')).send({ kind: 'louvor', text: 'Mais um' });
  expect(sexto.status).toBe(400);
  expect(sexto.body.message).toMatch(/5 pedidos nesta hora/);
});
