// Plano de leitura da Bíblia: cada um no seu ritmo, as estrelas de cada capítulo, o bônus da semana e a soma das igrejas
jest.mock('../src/config/database', () => {
  const db = { plans: [], readings: [], events: [], users: [], congregations: [] };
  let n = 0;
  const unique = () => Object.assign(new Error('repetido'), { code: 'P2002' });
  const inDay = (e, d) => d === undefined || (typeof d === 'string' ? e.day === d : (!d.gte || e.day >= d.gte) && (!d.lte || e.day <= d.lte) && (!d.lt || e.day < d.lt));
  const event = (e, w) => (!w.userId || e.userId === w.userId) && (!w.refId || e.refId === w.refId) && inDay(e, w.day)
    && (!w.action || (typeof w.action === 'string' ? e.action === w.action : w.action.in.includes(e.action)));
  const withUser = (p) => ({ ...p, user: db.users.find((u) => u.id === p.userId) });
  const plan = (p, w) => (!w.userId || (w.userId.not ? p.userId !== w.userId.not : p.userId === w.userId)) && (!w.churchId || p.churchId === w.churchId) && (!w.year || p.year === w.year)
    && (!w.kind || p.kind !== null) && (!w.user || withUser(p).user.status === w.user.status) && (!w.OR || p.ntAt || p.bibleAt);
  return {
    getPrismaClient: () => ({
      db,
      biblePlan: {
        findUnique: async ({ where: { userId_year: k } }) => db.plans.find((p) => p.userId === k.userId && p.year === k.year) || null,
        findMany: async ({ where }) => db.plans.filter((p) => plan(p, where)).map(withUser),
        count: async ({ where }) => db.plans.filter((p) => plan(p, where)).length,
        update: async ({ where, data }) => Object.assign(db.plans.find((p) => p.id === where.id), data),
        upsert: async ({ where: { userId_year: k }, update, create }) => {
          const found = db.plans.find((p) => p.userId === k.userId && p.year === k.year);
          if (found) return Object.assign(found, update);
          db.plans.push({ id: `p${n += 1}`, ntAt: null, bibleAt: null, ...create }); return db.plans[db.plans.length - 1];
        },
      },
      bibleReading: {
        findMany: async ({ where }) => db.readings.filter((r) => r.userId === where.userId && r.year === where.year),
        create: async ({ data }) => {
          if (db.readings.some((r) => r.userId === data.userId && r.year === data.year && r.book === data.book && r.chapter === data.chapter)) throw unique();
          db.readings.push(data); return data;
        },
        createMany: async ({ data }) => { db.readings.push(...data); return { count: data.length }; },
        groupBy: async ({ where }) => {
          const g = {};
          db.readings.filter((r) => r.churchId === where.churchId && r.year === where.year).forEach((r) => { g[r.userId] = (g[r.userId] || 0) + 1; });
          return Object.entries(g).map(([userId, c]) => ({ userId, _count: { _all: c } }));
        },
      },
      pointEvent: {
        findMany: async ({ where }) => db.events.filter((e) => event(e, where)),
        count: async ({ where }) => db.events.filter((e) => event(e, where)).length,
        aggregate: async ({ where }) => ({ _sum: { points: db.events.filter((e) => event(e, where)).reduce((s, e) => s + e.points, 0) } }),
        create: async ({ data }) => {
          if (db.events.some((e) => e.userId === data.userId && e.action === data.action && e.refId === data.refId)) throw unique();
          db.events.push(data); return data;
        },
      },
      congregation: { findMany: async () => db.congregations },
      user: {
        findUnique: async ({ where }) => { const u = db.users.find((x) => x.id === where.id); return u ? { ...u, congregation: db.congregations.find((c) => c.id === u.congregationId) } : null; },
        findMany: async ({ where }) => db.users.filter((u) => where.id.in.includes(u.id)),
      },
    }),
  };
});

const { getPrismaClient } = require('../src/config/database');
const plan = require('../src/modules/bible/plan.service');
const { BOOKS } = require('../src/modules/bible/books');

const db = getPrismaClient().db;
const at = (day, hour = 12) => new Date(`${day}T${String(hour).padStart(2, '0')}:00:00-05:00`);
const ana = { id: 'ana', role: 'member', churchId: 'c1', congregationId: 'chicopee' };
const label = (list) => list.map((c) => `${c.book} ${c.chapter}`).join(', ');
const addDays = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

beforeEach(() => {
  for (const list of Object.values(db)) list.length = 0;
  db.congregations.push({ id: 'sede', name: 'UMADBRÁS Sede', scoreWithId: null }, { id: 'chicopee', name: 'UMADBRÁS Chicopee', scoreWithId: 'sede' }, { id: 'waterbury', name: 'UMADBRÁS Waterbury', scoreWithId: null });
  db.users.push({ ...ana, name: 'Ana', status: 'active' }, { id: 'bia', name: 'Bia', role: 'member', status: 'active', churchId: 'c1', congregationId: 'sede' }, { id: 'caio', name: 'Caio', role: 'member', status: 'active', churchId: 'c1', congregationId: 'waterbury' });
});

describe('a ordem da leitura', () => {
  test('o Novo Testamento vai de Mateus 1 a Apocalipse 22, sem pular nada', () => {
    expect(plan.ORDER.nt).toHaveLength(260);
    expect(label(plan.ORDER.nt.slice(0, 2))).toBe('MAT 1, MAT 2');
    expect(label(plan.ORDER.nt.slice(-1))).toBe('REV 22');
  });
  test('a Bíblia toda tem cada capítulo uma vez, na ordem dentro de cada livro', () => {
    const order = plan.ORDER.biblia;
    expect(new Set(order.map((c) => `${c.book}:${c.chapter}`)).size).toBe(1189);
    for (const b of BOOKS) expect(order.filter((c) => c.book === b.id).map((c) => c.chapter)).toEqual(Array.from({ length: b.chapters }, (_, i) => i + 1));
    // Os capítulos do mesmo livro ficam seguidos no dia; Antigo, Novo e Salmos aparecem todas as semanas
    expect(label(order.slice(0, 6))).toBe('GEN 1, GEN 2, MAT 1, GEN 3, GEN 4, PSA 1');
    const track = (c) => (['PSA', 'PRO'].includes(c.book) ? 'salmos' : plan.ORDER.nt.some((x) => x.book === c.book) ? 'novo' : 'antigo');
    for (let i = 0; i < order.length; i += 24) expect(new Set(order.slice(i, i + 24).map(track)).size).toBe(3);
  });
  test('quem começa na segunda, 4 de janeiro, e lê todo dia acaba os dois planos em 2027', () => {
    for (const [kind, last] of [['nt', '2027-12-31'], ['biblia', '2027-12-17']]) {
      let day = '2027-01-04'; let left = plan.ORDER[kind].length;
      for (;;) { left -= plan.PLANS[kind].days[(new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7]; if (left <= 0) break; day = addDays(day, 1); }
      expect(day).toBe(last);
    }
    for (const { days, week } of Object.values(plan.PLANS)) expect(days.reduce((a, b) => a + b)).toBe(week);
  });
});

describe('onde a pessoa está', () => {
  const read = (...list) => list.map((text) => { const [book, chapter, day] = text.split(' '); return { book, chapter: Number(chapter), day }; });

  test('a leitura de hoje é o próximo capítulo; depois de lido, o dia está feito', () => {
    const before = plan.progressOf('nt', read('MAT 1 2027-01-04'), '2027-01-05');
    expect(before.today).toEqual({ goal: 1, done: 0, list: [{ book: 'MAT', chapter: 2, read: false }] });
    const after = plan.progressOf('nt', read('MAT 1 2027-01-04', 'MAT 2 2027-01-05'), '2027-01-05');
    expect(after.today.list).toEqual([{ book: 'MAT', chapter: 2, read: true }]);
    expect(after.next).toEqual({ book: 'MAT', chapter: 3 });
  });
  test('quem ficou semanas sem ler continua de onde parou: nada conta atraso', () => {
    const back = plan.progressOf('nt', read('MAT 1 2027-01-04', 'MAT 2 2027-01-05'), '2027-03-10');
    expect(back.next).toEqual({ book: 'MAT', chapter: 3 });
    expect(back.today.list).toHaveLength(1);
    expect(back.week).toEqual({ goal: 5, done: 0, bonus: 10 });
    expect(JSON.stringify(back)).not.toMatch(/atras|late|missed/i);
  });
  test('sábado e domingo são livres no Novo Testamento, mas ainda servem para fechar a semana', () => {
    const list = read('MAT 1 2027-01-04', 'MAT 2 2027-01-06', 'MAT 3 2027-01-09');
    expect(plan.progressOf('nt', list, '2027-01-10')).toMatchObject({ today: { goal: 0, list: [] }, week: { done: 3 }, next: { book: 'MAT', chapter: 4 } });
    // Na segunda, a semana começa de novo
    expect(plan.progressOf('nt', list, '2027-01-11').week.done).toBe(0);
  });
  test('ler fora da ordem também acende; no Novo Testamento, o Antigo não entra na conta', () => {
    const p = plan.progressOf('nt', read('JHN 3 2027-01-04', 'GEN 1 2027-01-04'), '2027-01-04');
    expect(p).toMatchObject({ count: 1, total: 260, next: { book: 'MAT', chapter: 1 }, week: { done: 1 } });
  });
  test('na Bíblia toda, o dia pede 3 ou 4 capítulos', () => {
    expect(label(plan.progressOf('biblia', [], '2027-01-04').today.list)).toBe('GEN 1, GEN 2, MAT 1');
    expect(plan.progressOf('biblia', [], '2027-01-08').today.list).toHaveLength(4);
  });
});

describe('começar, trocar e sair', () => {
  test('o que já tinha lido neste ano entra aceso, sem repetir; o do ano passado não', async () => {
    const points = (refId, day) => db.events.push({ userId: 'ana', action: 'biblia', refId, day, points: 2 });
    points('MAT:1:2027-01-01', '2027-01-01'); points('MAT:1:2027-01-02', '2027-01-02'); points('PSA:23:2027-01-02', '2027-01-02'); points('MAT:2:2026-12-20', '2026-12-20');
    const data = await plan.choose(ana, 'nt', at('2027-01-04'));
    expect(data).toMatchObject({ year: 2027, kind: 'nt', count: 1, read: { MAT: [1], PSA: [23] }, next: { book: 'MAT', chapter: 2 } });
  });
  test('trocar de plano não apaga nada, e sair guarda a leitura', async () => {
    await plan.choose(ana, 'nt', at('2027-01-04'));
    await plan.record(ana, { book: 'MAT', chapter: 1, day: '2027-01-04' });
    expect(await plan.choose(ana, 'biblia', at('2027-01-05'))).toMatchObject({ kind: 'biblia', count: 1, total: 1189, next: { book: 'GEN', chapter: 1 } });
    expect(await plan.choose(ana, null, at('2027-01-05'))).toMatchObject({ kind: null, left: true, read: { MAT: [1] } });
    expect(await plan.nextOf(ana, at('2027-01-05'))).toBeNull();
    await expect(plan.choose(ana, 'atalho')).rejects.toThrow('Escolha um plano');
  });
});

describe('cada capítulo lido', () => {
  const week = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'];

  test('acende uma estrela, uma vez só', async () => {
    await plan.choose(ana, 'nt', at('2027-01-04'));
    expect(await plan.record(ana, { book: 'MAT', chapter: 1, day: '2027-01-04' })).toMatchObject({
      read: [1], bookDone: false, todayDone: true, finished: null, next: { book: 'MAT', chapter: 2 }, week: { done: 1, goal: 5, bonusNow: 0 },
    });
    expect(await plan.record(ana, { book: 'MAT', chapter: 1, day: '2027-01-05' })).toBeNull();
    expect(db.readings).toHaveLength(1);
  });
  test('sem plano, a leitura fica guardada para quando a pessoa começar; o responsável não tem plano', async () => {
    expect(await plan.record(ana, { book: 'MAT', chapter: 1, day: '2027-01-04' })).toBeNull();
    expect(await plan.record({ id: 'pai', role: 'guardian', churchId: 'c1' }, { book: 'MAT', chapter: 1, day: '2027-01-04' })).toBeNull();
    expect(db.readings).toHaveLength(1);
    expect((await plan.choose(ana, 'nt', at('2027-01-04'))).count).toBe(1);
  });
  test('o quinto capítulo da semana dá o bônus, e só uma vez, mesmo trocando de plano', async () => {
    await plan.choose(ana, 'nt', at('2027-01-04'));
    const bonus = [];
    for (const [i, day] of week.entries()) bonus.push((await plan.record(ana, { book: 'MAT', chapter: i + 1, day })).week.bonusNow);
    expect(bonus).toEqual([0, 0, 0, 0, 10]);
    expect((await plan.record(ana, { book: 'MAT', chapter: 6, day: '2027-01-09' })).week.bonusNow).toBe(0);
    await plan.choose(ana, 'biblia', at('2027-01-09'));
    for (const c of plan.ORDER.biblia.filter((x) => x.book !== 'MAT').slice(0, 24)) await plan.record(ana, { ...c, day: '2027-01-10' });
    expect(db.events.filter((e) => e.action.startsWith('plano'))).toHaveLength(1);
    // Na semana seguinte vale de novo, com os pontos da Bíblia toda
    for (const c of plan.ORDER.biblia.filter((x) => x.book !== 'MAT').slice(24, 48)) await plan.record(ana, { ...c, day: '2027-01-12' });
    expect(db.events.filter((e) => e.action.startsWith('plano')).map((e) => e.points)).toEqual([10, 20]);
  });
  test('o último capítulo do livro avisa que o desenho está pronto; o último do plano dá a medalha', async () => {
    await plan.choose(ana, 'nt', at('2027-01-04'));
    db.readings.push(...plan.ORDER.nt.slice(0, 27).map((c) => ({ ...c, day: '2027-01-04', year: 2027, userId: 'ana', churchId: 'c1' })));
    expect(await plan.record(ana, { book: 'MAT', chapter: 28, day: '2027-02-10' })).toMatchObject({ bookDone: true, finished: null, next: { book: 'MRK', chapter: 1 } });
    expect(await plan.medalsOf(ana, 'ana')).toEqual([]);
    db.readings.push(...plan.ORDER.nt.slice(28, 259).map((c) => ({ ...c, day: '2027-02-11', year: 2027, userId: 'ana', churchId: 'c1' })));
    expect(await plan.record(ana, { book: 'REV', chapter: 22, day: '2027-12-31' })).toMatchObject({ bookDone: true, finished: 'nt', next: null });
    expect(await plan.medalsOf({ id: 'bia', role: 'member', churchId: 'c1' }, 'ana')).toEqual([{ year: 2027, kind: 'nt' }]);
    // Sair do plano não tira a medalha; quem é de outra comunidade não a vê
    await plan.choose(ana, null, at('2027-12-31'));
    expect(await plan.medalsOf(ana, 'ana')).toHaveLength(1);
    await expect(plan.medalsOf({ id: 'x', role: 'member', churchId: 'c2' }, 'ana')).rejects.toThrow('Pessoa não encontrada');
  });
});

describe('as igrejas juntas', () => {
  test('Chicopee soma com a Sede, como no placar, e ninguém vê quanto cada um leu', async () => {
    for (const [id, congregationId, chapters] of [['ana', 'chicopee', 2], ['bia', 'sede', 3], ['caio', 'waterbury', 4]]) {
      const user = { id, role: 'member', churchId: 'c1', congregationId };
      await plan.choose(user, 'nt', at('2027-01-04'));
      for (let c = 1; c <= chapters; c += 1) await plan.record(user, { book: 'MAT', chapter: c, day: '2027-01-04' });
    }
    db.users.find((u) => u.id === 'caio').status = 'inactive';
    db.users.push({ id: 'duda', name: 'Duda', role: 'member', status: 'active', churchId: 'c1', congregationId: 'waterbury' });
    await plan.choose({ id: 'duda', role: 'member', churchId: 'c1' }, 'biblia', at('2027-01-04'));
    const data = await plan.mine(ana, at('2027-01-04'));
    expect(data.churches).toEqual([{ id: 'sede', name: 'UMADBRÁS Sede + Chicopee', chapters: 5 }, { id: 'waterbury', name: 'UMADBRÁS Waterbury', chapters: 4 }]);
    // Quem lê com a Ana: a Bia e a Duda (a conta do Caio está parada, e ela mesma não se conta)
    expect(data.readers).toMatchObject({ total: 2, people: [{ id: 'bia' }, { id: 'duda' }] });
    expect(data.read).toEqual({ MAT: [1, 2] });
  });
});
