// Igrejas da comunidade: a secretaria organiza, o jovem escolhe a sua, o auxiliar faz a chamada só da sua igreja
const App = require('../../src/app');
const { getPrismaClient, disconnectPrisma } = require('../../src/config/database');

const stamp = Date.now();
let server;
let BASE;

const call = async (method, path, token, body) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch { /* sem corpo */ }
  return { status: res.status, ...json };
};

const s = {};

const addMember = async (name) => {
  const email = `cg${name.toLowerCase()}${stamp}@t.com`;
  const res = await call('POST', '/auth/register-member', s.leader.token, {
    name, email, password: 'Senha1234', confirmPassword: 'Senha1234', churchId: s.churchId, birthDate: '1996-04-04',
  });
  expect(res.status).toBe(201);
  const login = await call('POST', '/auth/login', null, { email, password: 'Senha1234' });
  return { id: login.data.user.id, token: login.data.token };
};

beforeAll(async () => {
  server = new App().getApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  BASE = `http://127.0.0.1:${server.address().port}/api`;
  const leader = await call('POST', '/auth/register', null, {
    name: 'Líder das Igrejas', email: `cglider${stamp}@t.com`, password: 'Senha1234', confirmPassword: 'Senha1234',
  });
  await getPrismaClient().user.update({ where: { id: leader.data.user.id }, data: { leaderVerifiedAt: new Date() } });
  const church = await call('POST', '/churches', leader.data.token, { name: 'UMADBRÁS Teste' });
  s.churchId = church.data.id;
  s.leader = { id: leader.data.user.id, token: church.session.token };
  s.ana = await addMember('Ana');
  s.bia = await addMember('Bia');
  s.caio = await addMember('Caio');
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await disconnectPrisma();
});

describe('igrejas da comunidade', () => {
  test('a liderança cria as igrejas; um jovem não', async () => {
    expect((await call('POST', '/congregations', s.ana.token, { name: 'UMADBRÁS Sede' })).status).toBe(403);
    s.sede = (await call('POST', '/congregations', s.leader.token, { name: 'UMADBRÁS Sede' })).data;
    s.water = (await call('POST', '/congregations', s.leader.token, { name: 'UMADBRÁS Waterbury' })).data;
    expect((await call('POST', '/congregations', s.leader.token, { name: 'UMADBRÁS Sede' })).status).toBe(400);
    const list = (await call('GET', '/congregations', s.ana.token)).data;
    expect(list.congregations.map((c) => c.name)).toEqual(['UMADBRÁS Sede', 'UMADBRÁS Waterbury']);
    expect(list.mine).toBeNull();
  });

  test('o jovem escolhe a sua igreja uma vez e ela chega à sessão', async () => {
    expect((await call('PUT', '/congregations/mine', s.ana.token, { congregationId: s.sede.id })).status).toBe(200);
    expect((await call('PUT', '/congregations/mine', s.ana.token, { congregationId: s.water.id })).status).toBe(400);
    expect((await call('GET', '/auth/me', s.ana.token)).data.user.congregationId).toBe(s.sede.id);
  });

  test('a secretaria muda a igreja de um jovem', async () => {
    expect((await call('PUT', `/congregations/members/${s.bia.id}`, s.leader.token, { congregationId: s.water.id })).status).toBe(200);
    expect((await call('PUT', `/congregations/members/${s.caio.id}`, s.leader.token, { congregationId: s.water.id })).status).toBe(200);
    expect((await call('PUT', `/congregations/members/${s.caio.id}`, s.ana.token, { congregationId: s.sede.id })).status).toBe(403);
  });

  test('auxiliar: precisa de igreja e faz a chamada só da sua', async () => {
    const ana = await call('PUT', `/panel/cargos/${s.ana.id}`, s.leader.token, { cargo: 'auxiliar' });
    expect(ana.status).toBe(200);
    const anaToken = (await call('GET', '/auth/me', s.ana.token)).data.token;
    const date = new Date().toISOString().slice(0, 10);

    // A chamada da Ana é sempre da Sede, mesmo que peça outra igreja
    const mine = await call('POST', '/panel/attendance', anaToken, { date, title: 'Culto', congregationId: s.water.id, presentIds: [s.ana.id] });
    expect(mine.status).toBe(201);
    expect(mine.data.congregationId).toBe(s.sede.id);
    // Não marca jovens de outra igreja
    expect((await call('POST', '/panel/attendance', anaToken, { date, title: 'Culto', presentIds: [s.bia.id] })).status).toBe(400);

    // A liderança faz uma chamada de Waterbury; a Ana não a vê nem a apaga
    const water = await call('POST', '/panel/attendance', s.leader.token, { date, title: 'Ensaio', congregationId: s.water.id, presentIds: [s.bia.id] });
    expect(water.status).toBe(201);
    expect((await call('GET', '/panel/attendance', anaToken)).data.map((c) => c.id)).toEqual([mine.data.id]);
    expect((await call('DELETE', `/panel/attendance/${water.data.id}`, anaToken)).status).toBe(404);
    expect((await call('GET', '/panel/attendance', s.leader.token)).data).toHaveLength(2);
  });

  test('campeonato do mês, visível para todos', async () => {
    const res = await call('GET', '/congregations/ranking', s.caio.token);
    expect(res.status).toBe(200);
    const byName = Object.fromEntries(res.data.congregations.map((c) => [c.name, c]));
    expect(byName['UMADBRÁS Sede']).toMatchObject({ members: 1, presences: 1, rate: 100 });
    expect(byName['UMADBRÁS Waterbury']).toMatchObject({ members: 2, presences: 1, rate: 50 });
  });

  test('apagar a igreja deixa os jovens sem igreja e tira o auxiliar', async () => {
    expect((await call('DELETE', `/congregations/${s.sede.id}`, s.leader.token)).status).toBe(200);
    const me = (await call('GET', '/auth/me', s.ana.token)).data.user;
    expect(me).toMatchObject({ congregationId: null, cargo: null });
  });
});
