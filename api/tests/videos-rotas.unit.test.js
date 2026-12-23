// Vídeos da liderança pelas rotas, como o celular chama: jovem sem permissão não posta direto, não fixa e não libera ninguém
jest.mock('../src/config/database', () => {
  const tables = { user: [], church: [], video: [] };
  let seq = 0;
  const match = (row, where = {}) => Object.entries(where).every(([k, v]) => (v && typeof v === 'object' && !(v instanceof Date) && 'in' in v ? v.in.includes(row[k]) : row[k] === v));
  const pick = (row, select) => (row && select ? Object.fromEntries(Object.keys(select).map((k) => [k, row[k] ?? null])) : row && { ...row });
  const rel = (v) => v && ({ ...v, user: tables.user.find((u) => u.id === v.userId) || null, church: tables.church.find((c) => c.id === v.churchId) || null });
  const model = (name) => ({
    findUnique: jest.fn(async ({ where, select }) => { const r = tables[name].find((x) => match(x, where)); return name === 'video' ? rel(r) || null : pick(r, select) || null; }),
    findFirst: jest.fn(async ({ where, select }) => pick(tables[name].find((x) => match(x, where)), select) || null),
    findMany: jest.fn(async ({ where } = {}) => tables[name].filter((x) => match(x, where)).map((r) => (name === 'video' ? rel(r) : { ...r }))),
    create: jest.fn(async ({ data }) => { const row = { id: `${name}${++seq}`, createdAt: new Date(), pinnedAt: null, ...data }; tables[name].push(row); return rel(row); }),
    update: jest.fn(async ({ where, data }) => { const r = tables[name].find((x) => match(x, where)); Object.assign(r, data); return name === 'video' ? rel(r) : { ...r }; }),
    delete: jest.fn(async ({ where }) => { tables[name] = tables[name].filter((x) => !match(x, where)); return {}; }),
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
const { notifyChurch } = require('../src/shared/utils/notifier');
const errorMiddleware = require('../src/shared/middlewares/error.middleware');

const db = getPrismaClient();
const app = express();
app.use(express.json());
app.use('/api/videos', require('../src/routes/video.routes'));
app.use(errorMiddleware);
const as = (id) => ({ Authorization: `Bearer ${jwt.sign({ id }, config.jwt.secret)}` });
const person = (id, role = 'member') => ({ id, name: id, email: `${id}@t.com`, role, status: 'active', churchId: 'c1', cargo: null, canPostVideo: false, birthDate: new Date('2001-03-10') });
const NORMAL = 'https://youtu.be/dQw4w9WgXcQ';
const SHORT = 'https://www.youtube.com/shorts/aqz-KE-bpKQ';

beforeEach(() => {
  Object.keys(db.tables).forEach((k) => { db.tables[k].length = 0; });
  db.tables.user.push(person('pastor', 'leader'), person('joao'), person('ana'));
  db.tables.church.push({ id: 'c1', name: 'UMADBRÁS-CT', leaderID: 'pastor' });
  notifyChurch.mockClear();
});

test('líder posta vídeo e Shorts direto pelo celular; a mocidade recebe aviso', async () => {
  const a = await request(app).post('/api/videos').set(as('pastor')).send({ url: NORMAL, title: 'Aviso do retiro', category: 'anuncio', pin: true });
  expect(a.status).toBe(201);
  expect(a.body.data).toMatchObject({ status: 'approved', format: 'video' });
  expect(a.body.data.pinnedAt).toBeTruthy();
  const b = await request(app).post('/api/videos').set(as('pastor')).send({ url: SHORT, title: 'Chamada pro culto', category: 'culto' });
  expect(b.body.data).toMatchObject({ status: 'approved', format: 'short' });
  expect(notifyChurch).toHaveBeenCalledTimes(2);
});

test('jovem: anúncio recusado, vídeo entra direto (sem aprovação e sem avisar a mocidade), não fixa nem libera', async () => {
  const anuncio = await request(app).post('/api/videos').set(as('joao')).send({ url: NORMAL, title: 'Meu anúncio', category: 'anuncio' });
  expect(anuncio.status).toBe(403);
  const louvor = await request(app).post('/api/videos').set(as('joao')).send({ url: NORMAL, title: 'Louvor', category: 'louvor', pin: true });
  expect(louvor.status).toBe(201);
  expect(louvor.body.data).toMatchObject({ status: 'approved', pinnedAt: null });
  expect(notifyChurch).not.toHaveBeenCalled();

  const lider = await request(app).post('/api/videos').set(as('pastor')).send({ url: SHORT, title: 'Do pastor', category: 'culto' });
  expect((await request(app).post(`/api/videos/${lider.body.data.id}/pin`).set(as('joao'))).status).toBe(403);
  expect((await request(app).delete(`/api/videos/${lider.body.data.id}`).set(as('joao'))).status).toBe(403);
  expect((await request(app).put('/api/videos/posters/ana').set(as('joao')).send({ allowed: true })).status).toBe(403);
  expect((await request(app).get('/api/videos/rights').set(as('joao'))).body.data).toMatchObject({ direct: true, announce: false, pin: false });
});

test('líder fixa, desfixa, libera alguém e apaga', async () => {
  const v = (await request(app).post('/api/videos').set(as('pastor')).send({ url: NORMAL, title: 'Culto de domingo', category: 'culto' })).body.data;
  expect((await request(app).post(`/api/videos/${v.id}/pin`).set(as('pastor'))).body.data.pinnedAt).toBeTruthy();
  expect((await request(app).delete(`/api/videos/${v.id}/pin`).set(as('pastor'))).body.data.pinnedAt).toBeNull();
  const lib = await request(app).put('/api/videos/posters/ana').set(as('pastor')).send({ allowed: true });
  expect(lib.status).toBe(200);
  expect((await request(app).get('/api/videos/rights').set(as('ana'))).body.data).toMatchObject({ direct: true, pin: false });
  const dela = await request(app).post('/api/videos').set(as('ana')).send({ url: SHORT, title: 'Ensaio', category: 'louvor' });
  expect(dela.body.data.status).toBe('approved');
  expect((await request(app).delete(`/api/videos/${v.id}`).set(as('pastor'))).status).toBe(200);
  expect(db.tables.video.find((x) => x.id === v.id)).toBeUndefined();
});
