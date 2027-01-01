// Pontos do campeonato: cada ação soma para o jovem e para a igreja dele, com limite por dia, sem repetir,
// e o placar é do mês (dia de Connecticut)
jest.mock('../src/config/database', () => {
  const db = { users: [], events: [], congregations: [{ id: 'sede', name: 'UMADBRÁS Sede', churchId: 'c1' }, { id: 'wtb', name: 'UMADBRÁS Waterbury', churchId: 'c1' }, { id: 'chi', name: 'UMADBRÁS Chicopee', churchId: 'c1' }] };
  const inRange = (day, r) => (!r ? true : typeof r === 'string' ? day === r : day >= r.gte && day < r.lt);
  const match = (e, w) => (!w.userId || e.userId === w.userId) && (!w.churchId || e.churchId === w.churchId) && inRange(e.day, w.day)
    && (!w.action || (w.action.in ? w.action.in.includes(e.action) : e.action === w.action))
    && (!w.refId || e.refId === w.refId)
    && (w.congregationId === undefined || (w.congregationId === null ? e.congregationId === null : w.congregationId.in ? w.congregationId.in.includes(e.congregationId) : w.congregationId.not === null ? e.congregationId !== null : e.congregationId === w.congregationId));
  const prisma = {
    db,
    user: {
      findUnique: async ({ where }) => {
        const u = db.users.find((x) => x.id === where.id);
        return u ? { ...u, congregation: db.congregations.find((c) => c.id === u.congregationId) || null } : null;
      },
      findMany: async ({ where }) => db.users.filter((u) => where.id.in.includes(u.id)).map((u) => ({ id: u.id, name: u.name })),
    },
    congregation: { findMany: async ({ where }) => db.congregations.filter((c) => c.churchId === where.churchId) },
    pointEvent: {
      count: async ({ where }) => db.events.filter((e) => match(e, where)).length,
      create: async ({ data }) => {
        if (db.events.some((e) => e.userId === data.userId && e.action === data.action && e.refId === data.refId)) { const err = new Error('unique'); err.code = 'P2002'; throw err; }
        db.events.push({ ...data });
      },
      deleteMany: async ({ where }) => { db.events = db.events.filter((e) => !match(e, where)); },
      updateMany: async ({ where, data }) => { db.events.filter((e) => match(e, where)).forEach((e) => Object.assign(e, data)); },
      aggregate: async ({ where }) => ({ _sum: { points: db.events.filter((e) => match(e, where)).reduce((n, e) => n + e.points, 0) || null } }),
      groupBy: async ({ by, where, take }) => {
        const sums = {};
        db.events.filter((e) => match(e, where)).forEach((e) => { const k = JSON.stringify(by.map((b) => e[b])); sums[k] = (sums[k] || 0) + e.points; });
        const rows = Object.entries(sums).map(([k, v]) => {
          const row = { _sum: { points: v } };
          JSON.parse(k).forEach((val, i) => { row[by[i]] = val; });
          return row;
        }).sort((a, b) => b._sum.points - a._sum.points);
        return take ? rows.slice(0, take) : rows;
      },
      findMany: async ({ where, distinct }) => {
        const rows = db.events.filter((e) => match(e, where));
        if (!distinct) return rows;
        const seen = new Set();
        return rows.filter((e) => { const k = distinct.map((d) => e[d]).join('|'); if (seen.has(k)) return false; seen.add(k); return true; });
      },
    },
  };
  return { getPrismaClient: () => prisma };
});

const { getPrismaClient } = require('../src/config/database');
const points = require('../src/modules/points/points.service');

const db = getPrismaClient().db;
// 11/12/2026 às 23h em Connecticut = 12/12 às 04h UTC: ainda é dia 11 lá
const LATE = new Date(Date.UTC(2026, 11, 12, 4, 0));

beforeEach(() => {
  db.events = [];
  db.users = [
    { id: 'ana', name: 'Ana', churchId: 'c1', congregationId: 'sede', status: 'active', role: 'member' },
    { id: 'bia', name: 'Bia', churchId: 'c1', congregationId: 'wtb', status: 'active', role: 'member' },
    { id: 'caio', name: 'Caio', churchId: 'c1', congregationId: null, status: 'active', role: 'member' },
  ];
});

test('o dia é o de Connecticut (23h ainda conta para hoje)', () => {
  expect(points.dayOf(LATE)).toBe('2026-12-11');
});

test('dá os pontos uma vez por coisa, para o jovem e a igreja dele', async () => {
  expect(await points.award({ userId: 'ana', action: 'presenca', refId: 'culto1', now: LATE })).toEqual({ points: 10, congregation: 'UMADBRÁS Sede' });
  expect(await points.award({ userId: 'ana', action: 'presenca', refId: 'culto1', now: LATE })).toBeNull();
  expect(db.events).toEqual([expect.objectContaining({ userId: 'ana', congregationId: 'sede', points: 10, day: '2026-12-11' })]);
});

test('limites por dia: 2 publicações, 5 comentários/orações juntos', async () => {
  for (let i = 0; i < 3; i++) await points.award({ userId: 'bia', action: 'publicacao', refId: `p${i}`, now: LATE });
  for (let i = 0; i < 4; i++) await points.award({ userId: 'bia', action: 'comentario', refId: `c${i}`, now: LATE });
  for (let i = 0; i < 3; i++) await points.award({ userId: 'bia', action: 'oracao', refId: `o${i}`, now: LATE });
  const by = (a) => db.events.filter((e) => e.action === a).length;
  expect(by('publicacao')).toBe(2);
  expect(by('comentario') + by('oracao')).toBe(5);
  // No dia seguinte volta a valer
  const next = new Date(LATE.getTime() + 24 * 3600 * 1000);
  expect(await points.award({ userId: 'bia', action: 'publicacao', refId: 'p9', now: next })).toMatchObject({ points: 3 });
});

test('apagar desfaz os pontos', async () => {
  await points.award({ userId: 'ana', action: 'publicacao', refId: 'p1', now: LATE });
  await points.revoke({ userId: 'ana', action: 'publicacao', refId: 'p1' });
  expect(db.events).toHaveLength(0);
});

test('sem igreja escolhida o ponto fica guardado; ao escolher, passa para a igreja', async () => {
  await points.award({ userId: 'caio', action: 'biblia', refId: 'JHN:3', now: LATE });
  let board = await points.scoreboard({ id: 'caio', churchId: 'c1' }, { now: LATE });
  expect(board.churches.every((c) => c.points === 0)).toBe(true);
  expect(board.myPoints).toBe(2);
  await points.claimForCongregation('caio', 'chi', LATE);
  board = await points.scoreboard({ id: 'caio', churchId: 'c1', congregationId: 'chi' }, { now: LATE });
  expect(board.churches[0]).toMatchObject({ name: 'UMADBRÁS Chicopee', points: 2 });
});

test('placar do mês: igrejas em ordem, 3 destaques e a campeã do mês passado', async () => {
  await points.award({ userId: 'ana', action: 'presenca', refId: 'c1', now: LATE });
  await points.award({ userId: 'bia', action: 'presenca', refId: 'c1', now: LATE });
  await points.award({ userId: 'bia', action: 'publicacao', refId: 'p1', now: LATE });
  await points.award({ userId: 'ana', action: 'presenca', refId: 'nov', day: '2026-11-20' });
  const board = await points.scoreboard({ id: 'ana', churchId: 'c1', congregationId: 'sede' }, { now: LATE });
  expect(board.month).toBe('2026-12');
  expect(board.churches.map((c) => [c.name, c.points])).toEqual([['UMADBRÁS Waterbury', 13], ['UMADBRÁS Sede', 10], ['UMADBRÁS Chicopee', 0]]);
  expect(board.myPoints).toBe(10);
  expect(board.top.map((t) => [t.name, t.points])).toEqual([['Bia', 13], ['Ana', 10]]);
  expect(board.lastChampion).toEqual({ name: 'UMADBRÁS Sede', points: 10, month: '2026-11' });
});

test('conta suspensa ou de responsável não pontua', async () => {
  db.users.push({ id: 'pai', churchId: 'c1', role: 'guardian', status: 'active' }, { id: 'sus', churchId: 'c1', role: 'member', status: 'suspended' });
  expect(await points.award({ userId: 'pai', action: 'voto', refId: 'x', now: LATE })).toBeNull();
  expect(await points.award({ userId: 'sus', action: 'voto', refId: 'x', now: LATE })).toBeNull();
});

// Curtir, story e Missão do dia (publicar + curtir + story + Bíblia no mesmo dia)
const DAY = new Date(Date.UTC(2026, 11, 20, 17, 0)); // 20/12/2026 meio-dia em Connecticut

test('curtir dá 1 ponto, uma vez por publicação, até 5 por dia', async () => {
  for (let i = 1; i <= 6; i++) await points.award({ userId: 'ana', action: 'curtida', refId: `post${i}`, now: DAY });
  await points.award({ userId: 'ana', action: 'curtida', refId: 'post1', now: DAY }); // descurtiu e curtiu de novo
  expect(db.events.filter((e) => e.action === 'curtida')).toHaveLength(5);
});

test('story dá 2 pontos, 1 por dia', async () => {
  expect(await points.award({ userId: 'ana', action: 'story', refId: 's1', now: DAY })).toMatchObject({ points: 2 });
  expect(await points.award({ userId: 'ana', action: 'story', refId: 's2', now: DAY })).toBeNull();
});

test('Missão do dia: +5 quando fecha as quatro ações no mesmo dia (uma vez)', async () => {
  await points.award({ userId: 'bia', action: 'publicacao', refId: 'p1', now: DAY });
  await points.award({ userId: 'bia', action: 'curtida', refId: 'p9', now: DAY });
  await points.award({ userId: 'bia', action: 'story', refId: 's1', now: DAY });
  expect(db.events.some((e) => e.action === 'missao')).toBe(false);
  const last = await points.award({ userId: 'bia', action: 'biblia', refId: 'gn:1:2026-12-20', day: '2026-12-20', now: DAY });
  expect(last).toMatchObject({ points: 2 + 5, mission: true });
  await points.award({ userId: 'bia', action: 'curtida', refId: 'p8', now: DAY });
  expect(db.events.filter((e) => e.action === 'missao')).toHaveLength(1);
  // apagou o story que fechava a missão: a missão sai junto
  await points.revoke({ userId: 'bia', action: 'story', refId: 's1' });
  expect(db.events.some((e) => e.action === 'missao')).toBe(false);
});

test('Campeonato do ano: o mês zera, mas os pontos somam na temporada (dez/2026 a dez/2027)', async () => {
  db.events.push(
    { userId: 'ana', churchId: 'c1', congregationId: 'sede', action: 'presenca', refId: 'a', day: '2026-12-05', points: 30 },
    { userId: 'bia', churchId: 'c1', congregationId: 'wtb', action: 'presenca', refId: 'b', day: '2026-12-06', points: 20 },
    { userId: 'bia', churchId: 'c1', congregationId: 'wtb', action: 'presenca', refId: 'c', day: '2027-01-10', points: 25 },
  );
  const board = await points.scoreboard({ id: 'bia', churchId: 'c1', congregationId: 'wtb' }, { now: new Date(Date.UTC(2027, 1, 3, 17)) });
  expect(board.churches.find((c) => c.id === 'wtb').points).toBe(0); // fevereiro começou do zero
  expect(board.season.start).toBe('2026-12');
  expect(board.season.end).toBe('2027-12');
  expect(board.season.churches.find((c) => c.id === 'wtb')).toMatchObject({ points: 45, monthsWon: 1 });
  expect(board.season.churches.find((c) => c.id === 'sede')).toMatchObject({ points: 30, monthsWon: 1 });
  expect(board.season.months.map((m) => [m.month, m.winnerId])).toEqual([['2026-12', 'sede'], ['2027-01', 'wtb']]);
  expect(points.seasonOf('2028-03')).toEqual({ start: '2028-01', end: '2028-12' });
});

describe('a festa da campeã do mês que acabou', () => {
  const ev = (userId, congregationId, day, pts) => db.events.push({ userId, churchId: 'c1', congregationId, action: 'presenca', refId: `${userId}-${day}-${db.events.length}`, day, points: pts });
  const ana = { id: 'ana', churchId: 'c1', congregationId: 'sede' };
  const bia = { id: 'bia', churchId: 'c1', congregationId: 'wtb' };
  // Meio-dia em Connecticut
  const noon = (y, m, d) => new Date(Date.UTC(y, m - 1, d, 17));
  const party = (who, now) => points.champion(who, { now });
  beforeEach(() => { db.congregations.find((c) => c.id === 'chi').scoreWithId = 'sede'; });
  afterEach(() => { delete db.congregations.find((c) => c.id === 'chi').scoreWithId; });

  test('Sede e Chicopee, que pontuam juntas, ganham juntas; cada um vê o que somou para elas', async () => {
    ev('ana', 'sede', '2026-12-05', 30); ev('caio', 'chi', '2026-12-31', 25); ev('bia', 'wtb', '2026-12-06', 50);
    ev('bia', 'wtb', '2027-01-01', 400); ev('ana', 'sede', '2026-11-30', 90); // fora de dezembro: não contam
    expect(await party(ana, noon(2027, 1, 1))).toEqual({ month: '2026-12', churches: ['Sede', 'Chicopee'], points: 55, mine: 30 });
    expect(await party(bia, noon(2027, 1, 1))).toEqual({ month: '2026-12', churches: ['Sede', 'Chicopee'], points: 55, mine: 0 });
  });

  test('do dia 1 ao dia 3, no dia de Connecticut; depois some, e no mês seguinte volta com a nova campeã', async () => {
    ev('ana', 'sede', '2026-12-05', 30); ev('bia', 'wtb', '2027-01-20', 10);
    expect(await party(ana, new Date(Date.UTC(2027, 0, 1, 4, 59)))).toBeNull(); // ainda é 31/12 lá
    expect((await party(ana, new Date(Date.UTC(2027, 0, 1, 5, 0)))).month).toBe('2026-12');
    expect((await party(ana, new Date(Date.UTC(2027, 0, 4, 4, 59)))).month).toBe('2026-12'); // dia 3, 23h59
    expect(await party(ana, new Date(Date.UTC(2027, 0, 4, 5, 0)))).toBeNull();
    expect(await party(ana, noon(2027, 1, 15))).toBeNull();
    expect(await party(ana, noon(2027, 2, 1))).toMatchObject({ month: '2027-01', churches: ['Waterbury'], points: 10 });
  });

  test('empate: festejam as duas; mês sem pontos, igreja sozinha ou pessoa sem comunidade: sem festa', async () => {
    expect(await party(ana, noon(2027, 1, 1))).toBeNull();
    ev('ana', 'sede', '2026-12-05', 40); ev('bia', 'wtb', '2026-12-06', 40);
    expect((await party(bia, noon(2027, 1, 1)))).toMatchObject({ churches: ['Sede', 'Chicopee', 'Waterbury'], points: 40, mine: 40 });
    expect(await party({ id: 'x', churchId: 'outra' }, noon(2027, 1, 1))).toBeNull();
    expect(await party({ id: 'adm', role: 'admin' }, noon(2027, 1, 1))).toBeNull();
  });

  test('uma chamada lançada depois ainda conta: a campeã do cartão é sempre a do placar', async () => {
    ev('ana', 'sede', '2026-12-05', 30); ev('bia', 'wtb', '2026-12-06', 20);
    const now = noon(2027, 1, 2);
    expect((await party(bia, now)).churches).toEqual(['Sede', 'Chicopee']);
    await points.award({ userId: 'bia', action: 'visitante', refId: 'v1', day: '2026-12-31' });
    expect((await party(bia, now)).churches).toEqual(['Waterbury']);
    expect((await points.scoreboard(bia, { now })).lastChampion).toMatchObject({ name: 'UMADBRÁS Waterbury', month: '2026-12' });
  });
});

test('Chicopee pontua junto com a Sede: uma linha só, a soma das duas, e é a linha de quem é de Chicopee', async () => {
  db.congregations.find((c) => c.id === 'chi').scoreWithId = 'sede';
  try {
    db.events.push(
      { userId: 'ana', churchId: 'c1', congregationId: 'sede', action: 'presenca', refId: 'a', day: '2026-12-05', points: 30 },
      { userId: 'caio', churchId: 'c1', congregationId: 'chi', action: 'presenca', refId: 'b', day: '2026-12-06', points: 25 },
      { userId: 'bia', churchId: 'c1', congregationId: 'wtb', action: 'presenca', refId: 'c', day: '2026-12-06', points: 50 },
    );
    const board = await points.scoreboard({ id: 'caio', churchId: 'c1', congregationId: 'chi' }, { now: LATE });
    expect(board.churches.map((c) => [c.name, c.points])).toEqual([['UMADBRÁS Sede + Chicopee', 55], ['UMADBRÁS Waterbury', 50]]);
    expect(board.myCongregationId).toBe('sede');
    expect(board.season.churches.map((c) => [c.id, c.points])).toEqual([['sede', 55], ['wtb', 50]]);
    // ninguém some: o ponto continua guardado na igreja do jovem
    expect(db.events.find((e) => e.userId === 'caio').congregationId).toBe('chi');
  } finally {
    delete db.congregations.find((c) => c.id === 'chi').scoreWithId;
  }
});

test('sem corrente: A queria juntar com B, mas B já soma com C; então A fica sozinha', () => {
  const { teams } = points.teamsOf([
    { id: 'a', name: 'UMADBRÁS A', scoreWithId: 'b' },
    { id: 'b', name: 'UMADBRÁS B', scoreWithId: 'c' },
    { id: 'c', name: 'UMADBRÁS C' },
  ]);
  expect(teams.map((t) => t.name)).toEqual(['UMADBRÁS A', 'UMADBRÁS C + B']);
});
