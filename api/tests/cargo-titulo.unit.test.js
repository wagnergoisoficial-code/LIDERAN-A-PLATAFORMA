// "Qual é o seu cargo?": escolher não dá acesso a nada; a liderança aprova; o vice-líder entra nos setores
jest.mock('../src/config/database', () => {
  const db = { church: { id: 'c1', name: 'UMADBRÁS-CT', leaderID: 'lider' }, users: [], notes: [] };
  const pick = (u, select) => (select ? Object.fromEntries(Object.keys(select).map((k) => [k, u[k]])) : { ...u });
  const prisma = {
    db,
    church: { findUnique: async () => ({ ...db.church }) },
    user: {
      update: async ({ where, data }) => Object.assign(db.users.find((u) => u.id === where.id), data),
      findMany: async ({ where, select }) => db.users.filter((u) => u.churchId === where.churchId
        && (where.role ? u.role === where.role : true)
        && (where.cargoRequest ? u.cargoRequest != null : true)).map((u) => pick(u, select)),
      findFirst: async ({ where, select }) => {
        const u = db.users.find((x) => x.id === where.id && x.churchId === where.churchId);
        return u ? pick(u, select) : null;
      },
    },
    notification: { createMany: async ({ data }) => { db.notes.push(...data); } },
  };
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/shared/utils/notifier', () => {
  const { getPrismaClient } = require('../src/config/database');
  const push = (ids, p) => { getPrismaClient().db.notes.push(...ids.map((userId) => ({ userId, ...p }))); };
  return { notifyUsers: async (ids, p) => push(ids, p), notifyUser: async (id, p) => push([id], p) };
});

const { getPrismaClient } = require('../src/config/database');
const titles = require('../src/modules/cargos/cargo-title.service');
const { hasCargo } = require('../src/shared/utils/church.util');

const db = getPrismaClient().db;
const church = db.church;
const lider = { id: 'lider', churchId: 'c1', role: 'leader', name: 'Wagner' };
const adult = { status: 'active', birthDate: new Date('1995-01-01'), age: 31, role: 'member', churchId: 'c1', cargo: null };

beforeEach(() => {
  db.notes = [];
  db.users = [
    { id: 'lider', ...adult, role: 'leader', name: 'Wagner' },
    { id: 'ana', ...adult, name: 'Ana' },
    { id: 'bia', ...adult, name: 'Bia' },
    { id: 'teen', ...adult, name: 'Teo', birthDate: new Date('2012-01-01'), age: 14 },
  ];
});
const user = (id) => db.users.find((u) => u.id === id);

test('escolher "1º Tesoureiro" só cria o pedido e avisa o líder; não abre a tesouraria', async () => {
  await titles.requestTitle(user('ana'), 'tesoureiro_1');
  expect(user('ana')).toMatchObject({ cargoRequest: 'tesoureiro_1', cargo: null });
  expect(user('ana').cargoTitle).toBeFalsy();
  expect(user('ana').cargoAskedAt).toBeInstanceOf(Date);
  expect(hasCargo(user('ana'), church, 'tesoureiro')).toBe(false);
  expect(db.notes).toEqual([expect.objectContaining({ userId: 'lider', title: 'Ana pediu o cargo de 1º Tesoureiro', linkType: 'cargos' })]);
});

test('"Não tenho cargo" fecha a pergunta sem pedido; cargo fora da lista é recusado', async () => {
  await titles.requestTitle(user('bia'), 'nenhum');
  expect(user('bia')).toMatchObject({ cargoRequest: null });
  expect(user('bia').cargoAskedAt).toBeInstanceOf(Date);
  await expect(titles.requestTitle(user('bia'), 'presidente')).rejects.toThrow('Escolha um cargo da lista');
});

test('o líder aprova: título no perfil, painel do setor e aviso para a pessoa', async () => {
  await titles.requestTitle(user('ana'), 'secretario_2');
  expect((await titles.listRequests(lider)).map((r) => r.requestLabel)).toEqual(['2º Secretário']);
  const done = await titles.approve(lider, 'ana');
  expect(done).toMatchObject({ cargoTitle: 'secretario_2', cargo: 'secretario' });
  expect(user('ana')).toMatchObject({ cargoTitle: 'secretario_2', cargoRequest: null, cargo: 'secretario' });
  expect(hasCargo(user('ana'), church, 'secretario')).toBe(true);
  expect(db.notes.pop()).toMatchObject({ userId: 'ana', title: 'Cargo aprovado: 2º Secretário', linkType: 'panel' });
});

test('só o líder aprova ou recusa; quem pediu não aprova o próprio pedido', async () => {
  await titles.requestTitle(user('ana'), 'tesoureiro_1');
  await expect(titles.approve(user('ana'), 'ana')).rejects.toThrow('Só a liderança');
  await expect(titles.listRequests(user('bia'))).rejects.toThrow('Só a liderança');
  await titles.reject(lider, 'ana');
  expect(user('ana')).toMatchObject({ cargoRequest: null, cargo: null });
  expect(db.notes.pop()).toMatchObject({ userId: 'ana', title: expect.stringContaining('não foi aprovado') });
});

test('cargo só de título (Vértice, Pastor) não mexe no painel; menor só recebe título', async () => {
  user('bia').cargo = 'regente';
  await titles.requestTitle(user('bia'), 'vertice');
  await titles.approve(lider, 'bia');
  expect(user('bia')).toMatchObject({ cargoTitle: 'vertice', cargo: 'regente' });
  await titles.requestTitle(user('teen'), 'vertice');
  await expect(titles.approve(lider, 'teen')).resolves.toMatchObject({ cargoTitle: 'vertice' });
  await titles.requestTitle(user('teen'), 'tesoureiro_1');
  await expect(titles.approve(lider, 'teen')).rejects.toThrow('adultos');
});

test('vice-líder entra na secretaria, tesouraria e regência, mas não na liderança nem no auxiliar', async () => {
  await titles.requestTitle(user('ana'), 'vice_lider');
  await titles.approve(lider, 'ana');
  const vice = user('ana');
  for (const area of ['secretario', 'tesoureiro', 'regente']) expect(hasCargo(vice, church, area)).toBe(true);
  expect(hasCargo(vice, church, 'auxiliar')).toBe(false);
  // Outra comunidade: nada
  expect(hasCargo({ ...vice, churchId: 'c2' }, church, 'tesoureiro')).toBe(false);
});
