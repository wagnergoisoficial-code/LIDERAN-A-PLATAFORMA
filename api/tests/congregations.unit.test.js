// Igrejas da comunidade: quem pode o quê, escolha da própria igreja e campeonato de presença (sem base de dados real)
jest.mock('../src/config/database', () => {
  const db = { churches: [], congregations: [], users: [], rollCalls: [] };
  const match = (row, where = {}) => Object.entries(where).every(([k, v]) => {
    if (v && typeof v === 'object' && !Array.isArray(v) && 'gte' in v) return row[k] >= v.gte && row[k] < v.lt;
    if (v && typeof v === 'object' && !Array.isArray(v) && 'in' in v) return v.in.includes(row[k]);
    return row[k] === v;
  });
  const prisma = {
    db,
    church: { findUnique: async ({ where }) => db.churches.find((c) => c.id === where.id) || null },
    congregation: {
      findFirst: async ({ where }) => db.congregations.find((c) => match(c, where)) || null,
      count: async ({ where }) => db.congregations.filter((c) => match(c, where)).length,
      updateMany: async ({ where, data }) => { db.congregations.filter((c) => match(c, where)).forEach((c) => Object.assign(c, data)); },
      create: async ({ data }) => {
        if (db.congregations.some((c) => c.churchId === data.churchId && c.name === data.name)) {
          const error = new Error('unique'); error.code = 'P2002'; throw error;
        }
        const row = { id: `g${db.congregations.length + 1}`, ...data };
        db.congregations.push(row);
        return { id: row.id, name: row.name };
      },
      update: async ({ where, data }) => Object.assign(db.congregations.find((c) => c.id === where.id), data),
      delete: async ({ where }) => {
        db.congregations = db.congregations.filter((c) => c.id !== where.id);
        db.users.forEach((u) => { if (u.congregationId === where.id) u.congregationId = null; });
        db.rollCalls.forEach((r) => { if (r.congregationId === where.id) r.congregationId = null; });
      },
      findMany: async ({ where, select }) => db.congregations.filter((c) => match(c, where))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => {
          const members = db.users.filter((u) => u.congregationId === c.id && u.status === 'active');
          return select._count
            ? { id: c.id, name: c.name, _count: { members: members.length } }
            : { id: c.id, name: c.name, members: members.map((m) => ({ id: m.id })) };
        }),
    },
    user: {
      count: async ({ where }) => db.users.filter((u) => match(u, where)).length,
      findFirst: async ({ where }) => db.users.find((u) => match(u, where)) || null,
      update: async ({ where, data }) => Object.assign(db.users.find((u) => u.id === where.id), data),
      updateMany: async ({ where, data }) => {
        const rows = db.users.filter((u) => match(u, where));
        rows.forEach((u) => Object.assign(u, data));
        return { count: rows.length };
      },
    },
    rollCall: {
      findMany: async ({ where }) => db.rollCalls.filter((r) => match(r, where))
        .map((r) => ({ congregationId: r.congregationId, present: r.present.map((userId) => ({ userId })) })),
    },
    $transaction: async (ops) => Promise.all(ops),
  };
  return { getPrismaClient: () => prisma };
});

const { getPrismaClient } = require('../src/config/database');
const service = require('../src/modules/congregations/congregation.service');

const db = getPrismaClient().db;
const leader = { id: 'lider', role: 'leader', churchId: 'c1' };
const secretary = { id: 'sec', role: 'member', cargo: 'secretario', churchId: 'c1' };
const member = (id, extra = {}) => ({ id, role: 'member', churchId: 'c1', status: 'active', cargo: null, congregationId: null, ...extra });

beforeEach(() => {
  db.churches = [{ id: 'c1', name: 'UMADBRÁS', leaderID: 'lider' }, { id: 'c2', name: 'Outra', leaderID: 'x' }];
  db.congregations = [];
  db.users = [];
  db.rollCalls = [];
});

describe('organizar as igrejas', () => {
  test('a liderança e a secretaria criam; um jovem não', async () => {
    await service.create(leader, { name: '  UMADBRÁS   Sede ' });
    await service.create(secretary, { name: 'UMADBRÁS Waterbury' });
    expect(db.congregations.map((c) => c.name)).toEqual(['UMADBRÁS Sede', 'UMADBRÁS Waterbury']);
    await expect(service.create(member('ana'), { name: 'Chicopee' })).rejects.toMatchObject({ statusCode: 403 });
  });

  test('nome repetido, vazio ou comprido é recusado', async () => {
    await service.create(leader, { name: 'UMADBRÁS Sede' });
    await expect(service.create(leader, { name: 'UMADBRÁS Sede' })).rejects.toMatchObject({ statusCode: 400, message: 'Já existe uma igreja com esse nome' });
    await expect(service.create(leader, { name: '   ' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.create(leader, { name: 'x'.repeat(61) })).rejects.toMatchObject({ statusCode: 400 });
  });

  test('a secretaria diz a igreja de cada jovem; igreja de outra comunidade não serve', async () => {
    const sede = await service.create(leader, { name: 'Sede' });
    db.congregations.push({ id: 'longe', name: 'Longe', churchId: 'c2' });
    db.users.push(member('ana'));
    await service.assign(secretary, 'ana', sede.id);
    expect(db.users[0].congregationId).toBe(sede.id);
    await expect(service.assign(secretary, 'ana', 'longe')).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.assign(member('bia'), 'ana', sede.id)).rejects.toMatchObject({ statusCode: 403 });
  });

  test('tirar a igreja ou apagá-la tira o cargo de auxiliar (não teria de quem fazer a chamada)', async () => {
    const sede = await service.create(leader, { name: 'Sede' });
    db.users.push(member('ana', { cargo: 'auxiliar', congregationId: sede.id }), member('bia', { cargo: 'auxiliar', congregationId: sede.id }));
    await service.assign(leader, 'ana', null);
    expect(db.users[0]).toMatchObject({ congregationId: null, cargo: null });
    await service.remove(leader, sede.id);
    expect(db.users[1]).toMatchObject({ congregationId: null, cargo: null });
  });
});

describe('o jovem escolhe a sua igreja', () => {
  test('escolhe uma vez; depois só a secretaria muda', async () => {
    const sede = await service.create(leader, { name: 'Sede' });
    const water = await service.create(leader, { name: 'Waterbury' });
    db.users.push(member('ana'));
    const ana = db.users[0];
    await service.chooseMine(ana, water.id);
    expect(ana.congregationId).toBe(water.id);
    await expect(service.chooseMine(ana, sede.id)).rejects.toMatchObject({ statusCode: 400 });
    expect(ana.congregationId).toBe(water.id);
  });

  test('a lista mostra quantos jovens tem cada igreja e quantos estão sem igreja', async () => {
    const sede = await service.create(leader, { name: 'Sede' });
    db.users.push(member('ana', { congregationId: sede.id }), member('bia'), member('caio', { status: 'blocked' }));
    const data = await service.list(member('ana', { congregationId: sede.id }));
    expect(data).toEqual({ congregations: [{ id: sede.id, name: 'Sede', members: 1, scoreWithId: null }], withoutCongregation: 1, mine: sede.id });
  });
});

describe('quem faz a chamada de quem', () => {
  test('secretaria e liderança: todas as igrejas; auxiliar: só a sua; outros: ninguém', async () => {
    expect((await service.attendanceScope(secretary)).congregationId).toBeNull();
    expect((await service.attendanceScope(leader)).congregationId).toBeNull();
    expect((await service.attendanceScope(member('ana', { cargo: 'auxiliar', congregationId: 'g9' }))).congregationId).toBe('g9');
    await expect(service.attendanceScope(member('bia', { cargo: 'auxiliar' }))).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.attendanceScope(member('caio'))).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.attendanceScope(member('dani', { cargo: 'tesoureiro' }))).rejects.toMatchObject({ statusCode: 403 });
  });
});

describe('campeonato das igrejas', () => {
  test('percentagem de presença: a igreja pequena pode ganhar à grande', async () => {
    const sede = await service.create(leader, { name: 'Sede' });
    const water = await service.create(leader, { name: 'Waterbury' });
    const chico = await service.create(leader, { name: 'Chicopee' });
    db.users.push(
      ...['s1', 's2', 's3', 's4'].map((id) => member(id, { congregationId: sede.id })),
      ...['w1', 'w2'].map((id) => member(id, { congregationId: water.id })),
      member('fora'),
    );
    const day = (d) => new Date(`2026-12-${d}T00:00:00Z`);
    db.rollCalls.push(
      // Chamada de todas as igrejas: Sede 2 de 4, Waterbury 2 de 2
      { churchId: 'c1', date: day('05'), congregationId: null, present: ['s1', 's2', 'w1', 'w2', 'fora'] },
      // Chamada só da Sede: 4 de 4
      { churchId: 'c1', date: day('12'), congregationId: sede.id, present: ['s1', 's2', 's3', 's4'] },
      // Fora do mês: não conta
      { churchId: 'c1', date: new Date('2026-11-30T00:00:00Z'), congregationId: null, present: ['w1'] },
      // Outra comunidade: não conta
      { churchId: 'c2', date: day('05'), congregationId: null, present: ['s1'] },
    );
    const { month, congregations } = await service.ranking(member('ana'), '2026-12');
    expect(month).toBe('2026-12');
    expect(congregations.map((c) => [c.name, c.rate, c.presences, c.meetings, c.members])).toEqual([
      ['Waterbury', 100, 2, 1, 2],
      ['Sede', 75, 6, 2, 4],
      ['Chicopee', null, 0, 0, 0],
    ]);
  });

  test('mês inválido usa o mês atual', () => {
    expect(service.monthRange('2026-13').month).toBe(new Date().toISOString().slice(0, 7));
    expect(service.monthRange('2026-02')).toMatchObject({ from: new Date('2026-02-01T00:00:00Z'), to: new Date('2026-03-01T00:00:00Z') });
  });
});
