// Medição de uso: última atividade (no máximo a cada 5 min), visualizações do feed sem repetir e a tela da liderança
jest.mock('../src/config/database', () => {
  const t = { church: [], user: [], feedView: [] };
  let seq = 0;
  const cmp = (v, c) => {
    if (c && typeof c === 'object' && !(c instanceof Date) && !Array.isArray(c)) {
      return Object.entries(c).every(([op, x]) => {
        if (op === 'in') return x.includes(v);
        if (op === 'gte') return v >= x;
        if (op === 'lt') return v < x;
        return false;
      });
    }
    return v === c;
  };
  const match = (row, where = {}) => Object.entries(where).every(([k, c]) => (k === 'OR' ? c.some((w) => match(row, w)) : cmp(row[k], c)));
  const model = (name) => ({
    findUnique: async ({ where }) => t[name].find((r) => match(r, where)) || null,
    findMany: async ({ where, take, orderBy } = {}) => {
      let rows = t[name].filter((r) => match(r, where));
      if (orderBy?.createdAt === 'desc') rows = rows.slice().sort((a, b) => b.createdAt - a.createdAt);
      if (orderBy?.name === 'asc') rows = rows.slice().sort((a, b) => a.name.localeCompare(b.name));
      return rows.slice(0, take || 1e9).map((r) => (name === 'user' ? { ...r, congregation: r.congregationId ? { name: r.congregationId } : null } : r));
    },
    create: async ({ data }) => {
      if (name === 'feedView' && t.feedView.some((r) => r.userId === data.userId && r.kind === data.kind && r.itemId === data.itemId)) {
        throw Object.assign(new Error('dup'), { code: 'P2002' });
      }
      const row = { id: `${name}${++seq}`, ...data };
      t[name].push(row);
      return row;
    },
    updateMany: jest.fn(async ({ where, data }) => { const rows = t[name].filter((r) => match(r, where)); rows.forEach((r) => Object.assign(r, data)); return { count: rows.length }; }),
    deleteMany: async ({ where }) => { const keep = t[name].filter((r) => !match(r, where)); const n = t[name].length - keep.length; t[name].splice(0, t[name].length, ...keep); return { count: n }; },
  });
  const prisma = { t };
  Object.keys(t).forEach((n) => { prisma[n] = model(n); });
  return { getPrismaClient: () => prisma };
});

const { getPrismaClient } = require('../src/config/database');
const activity = require('../src/modules/activity/activity.service');

const db = getPrismaClient();
const { t } = db;
// 28/12/2026 em Connecticut (inverno, UTC-5): dia d, hora h → Date
const at = (h, day = 28, m = 0) => new Date(Date.UTC(2026, 11, day, h + 5, m));
const person = (id, extra = {}) => ({ id, name: `${id[0].toUpperCase()}${id.slice(1)}`, profileImage: null, churchId: 'c1', role: 'member', status: 'active', congregationId: 'Waterbury', lastActiveAt: null, ...extra });

beforeEach(() => {
  Object.values(t).forEach((list) => list.splice(0));
  jest.clearAllMocks();
  t.church.push({ id: 'c1', leaderID: 'lider', name: 'UMADBRÁS' });
});

test('última atividade: grava na primeira vez e depois só a cada 5 minutos', () => {
  const ana = person('ana');
  t.user.push(ana);
  activity.touch(ana, at(10));
  expect(db.user.updateMany).toHaveBeenCalledTimes(1);
  expect(db.user.updateMany).toHaveBeenLastCalledWith({ where: { id: 'ana' }, data: { lastActiveAt: at(10) } });
  activity.touch({ ...ana, lastActiveAt: at(10) }, at(10, 28, 4));   // 4 min depois: não grava
  expect(db.user.updateMany).toHaveBeenCalledTimes(1);
  activity.touch({ ...ana, lastActiveAt: at(10) }, at(10, 28, 6));   // 6 min depois: grava
  expect(db.user.updateMany).toHaveBeenCalledTimes(2);
});

test('última atividade nunca derruba o pedido', () => {
  db.user.updateMany.mockImplementationOnce(() => { throw new Error('banco fora'); });
  expect(() => activity.touch(person('ana'), at(10))).not.toThrow();
  db.user.updateMany.mockImplementationOnce(() => Promise.reject(new Error('banco fora')));
  expect(() => activity.touch(person('bia'), at(10))).not.toThrow();
});

test('visualizações: grava a primeira vez de cada item, ignora repetidos e tipos estranhos', async () => {
  const ana = person('ana');
  const first = await activity.recordViews(ana, [
    { kind: 'post', id: 'p1' }, { kind: 'post', id: 'p1' }, { kind: 'prayer', id: 'r1' },
    { kind: 'hacker', id: 'x' }, { kind: 'post', id: '' }, { kind: 'video', id: 'v'.repeat(80) },
  ], at(9));
  expect(first).toEqual({ recorded: 2 });
  const again = await activity.recordViews(ana, [{ kind: 'post', id: 'p1' }, { kind: 'poll', id: 'q1' }], at(11));
  expect(again).toEqual({ recorded: 1 });
  expect(t.feedView.find((v) => v.itemId === 'p1').createdAt).toEqual(at(9)); // fica a primeira vez
  expect((await activity.myViews(ana, at(12))).sort()).toEqual(['poll:q1', 'post:p1', 'prayer:r1']);
  await expect(activity.recordViews(ana, 'nada', at(12))).rejects.toThrow('inválida');
  // Abrir o devocional é guardado à parte de só passar por ele
  expect(await activity.recordViews(ana, [{ kind: 'devotional', id: 'd1' }, { kind: 'devotional_open', id: 'd1' }], at(12))).toEqual({ recorded: 2 });
});

test('o feed só recebe o que a pessoa viu no último mês', async () => {
  const ana = person('ana');
  await activity.recordViews(ana, [{ kind: 'post', id: 'velho' }], at(9, 1));
  await activity.recordViews(ana, [{ kind: 'post', id: 'novo' }], at(9, 27));
  expect(await activity.myViews(ana, new Date(Date.UTC(2027, 0, 5, 15)))).toEqual(['post:novo']);
});

test('liderança: hoje, 7 dias, quem sumiu (3 a 6 dias, 7 ou mais) e quem ainda não tem registro', async () => {
  t.user.push(
    person('hoje', { lastActiveAt: at(8) }),
    person('ontem', { lastActiveAt: at(22, 27) }),
    person('tres', { lastActiveAt: at(23, 25) }),
    person('seis', { lastActiveAt: at(7, 22) }),
    person('sete', { lastActiveAt: at(7, 21) }),
    person('nunca'),
    person('lider', { role: 'leader', lastActiveAt: at(9) }),
    person('suspenso', { status: 'suspended', lastActiveAt: at(9, 1) }),
    person('pai', { role: 'guardian', lastActiveAt: at(9, 1) }),
    person('outra', { churchId: 'c2', lastActiveAt: at(9, 1) }),
  );
  const lider = t.user.find((u) => u.id === 'lider');
  const r = await activity.churchOverview(lider, at(20));
  expect(r).toMatchObject({ total: 7, activeToday: 2, active7d: 5 });
  expect(r.away3to6.map((p) => [p.id, p.days])).toEqual([['tres', 3], ['seis', 6]]);
  expect(r.away7plus.map((p) => [p.id, p.days])).toEqual([['sete', 7]]);
  expect(r.never.map((p) => p.id)).toEqual(['nunca']);
  // jovem não abre a tela
  await expect(activity.churchOverview(t.user.find((u) => u.id === 'hoje'), at(20))).rejects.toThrow('só para a liderança');
});
