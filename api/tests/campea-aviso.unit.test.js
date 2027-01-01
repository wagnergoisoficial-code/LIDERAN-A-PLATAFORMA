// O aviso da festa da campeã no celular dos jovens (champion-notice.service): o líder manda para todos ou só para os
// campeões, das 8h às 21h, e cada grupo recebe uma vez por mês, com o seu texto.
jest.mock('../src/config/database', () => {
  const db = { users: [], events: [], settings: {}, congregations: [] };
  const is = (value, want) => (want?.in ? want.in.includes(value) : want === undefined || value === want);
  const scored = ({ userId, day, congregationId }) => db.events.filter((e) => is(e.userId, userId) && is(e.congregationId, congregationId?.not === null ? undefined : congregationId) && e.day >= day.gte && e.day < day.lt);
  const sums = (rows, key) => Object.entries(rows.reduce((all, e) => ({ ...all, [e[key]]: (all[e[key]] || 0) + e.points }), {})).map(([k, points]) => ({ [key]: k, _sum: { points } }));
  const prisma = {
    db,
    church: { findUnique: async () => ({ id: 'c1', leaderID: 'dono' }) },
    congregation: { findMany: async () => db.congregations },
    user: {
      findMany: async ({ where }) => db.users.filter((u) => is(u.id, where.id) && is(u.status, where.status) && is(u.role, where.role) && is(u.congregationId, where.congregationId) && is(u.language, where.language))
        .map((u) => ({ id: u.id, name: u.name, congregationId: u.congregationId, _count: { pushSubscriptions: u.phones || 0 } })),
    },
    pointEvent: {
      groupBy: async ({ by, where }) => sums(scored(where), by[0]),
      aggregate: async ({ where }) => ({ _sum: { points: scored(where).reduce((n, e) => n + e.points, 0) || null } }),
    },
    appSetting: {
      findUnique: async ({ where }) => (db.settings[where.key] ? { key: where.key, value: db.settings[where.key] } : null),
      create: async ({ data }) => {
        if (db.settings[data.key]) throw Object.assign(new Error('duplicado'), { code: 'P2002' });
        db.settings[data.key] = data.value;
      },
    },
    notification: { createMany: async ({ data }) => { db.bell.push(...data); } },
  };
  return { getPrismaClient: () => prisma };
});

const push = require('../src/modules/push/push.service');
const notice = require('../src/modules/points/champion-notice.service');
const { getPrismaClient } = require('../src/config/database');

const db = getPrismaClient().db;
const at = (day, hour, minute = 0) => new Date(Date.UTC(2027, 0, day, hour + 5, minute)); // janeiro: Connecticut = UTC-5
const leader = { id: 'lia', role: 'leader', churchId: 'c1' };
const NOON = at(1, 12);

let phone;
beforeEach(() => {
  phone = [];
  jest.spyOn(push, 'sendToUsers').mockImplementation(async (ids, payload) => { ids.forEach((id) => phone.push({ id, ...payload })); return { sent: ids.length }; });
  db.settings = {}; db.bell = [];
  db.congregations = [
    { id: 'chi', name: 'UMADBRÁS Chicopee', scoreWithId: 'sede' }, { id: 'sede', name: 'UMADBRÁS Sede', scoreWithId: null }, { id: 'wtb', name: 'UMADBRÁS Waterbury', scoreWithId: null },
  ];
  const person = (id, name, congregationId, more) => ({ id, name, congregationId, status: 'active', role: 'member', language: 'pt', phones: 1, ...more });
  db.users = [
    person('ana', 'ana de Teste', 'sede'), person('joao', 'João de Teste', 'chi', { phones: 0 }), person('leo', 'Leo', 'sede'), person('zoe', 'Zoe Test', 'sede', { language: 'en' }),
    person('lia', 'Lia', 'wtb', { role: 'leader' }), person('bia', 'Bia', 'wtb'), person('sol', 'Sol', null),
    person('novo', 'Novo', 'sede', { status: 'pending_authorization' }), person('fora', 'Fora', 'sede', { status: 'suspended' }), person('mae', 'Mãe', 'sede', { role: 'guardian' }),
  ];
  const ev = (userId, congregationId, points, day = '2026-12-10') => ({ userId, congregationId, points, day });
  db.events = [ev('ana', 'sede', 1152), ev('joao', 'chi', 40), ev('leo', 'sede', 2), ev('zoe', 'sede', 6000), ev('bia', 'wtb', 900), ev('ana', 'sede', 77, '2027-01-01')];
});
afterEach(() => jest.restoreAllMocks());

const ids = () => phone.map((p) => p.id).sort();
const of = (id) => phone.find((p) => p.id === id);
const CHAMPIONS = ['ana', 'joao', 'leo', 'zoe'];
const OTHERS = ['bia', 'lia', 'sol'];

test('só para os campeões: cada um recebe um aviso, com o seu nome e os seus pontos; os outros, nenhum', async () => {
  expect(await notice.send(leader, { now: NOON })).toEqual({ people: 4 });
  expect(ids()).toEqual(CHAMPIONS);
  expect(db.bell.map((n) => n.userId).sort()).toEqual(CHAMPIONS);
  expect(of('ana')).toMatchObject({ title: '🏆 Sede e Chicopee, campeãs de dezembro', body: 'Parabéns, Ana! Você somou 1.152 dos 7.194 pontos. Toque para ver a festa.', url: '/', tag: 'campea-2026-12' });
  expect(of('joao').body).toBe('Parabéns, João! Você somou 40 dos 7.194 pontos. Toque para ver a festa.');
  expect(of('zoe')).toMatchObject({ title: '🏆 Sede and Chicopee, December champions', body: 'Congratulations, Zoe! You scored 6,000 of the 7,194 points. Tap to see the party.' });
});

test('para todos: quem não ganhou lê que a corrida recomeçou, sem parabéns nem pontos; conta parada ou de responsável, nada', async () => {
  expect(await notice.send(leader, { all: true, now: NOON })).toEqual({ people: 7 });
  expect(ids()).toEqual([...CHAMPIONS, ...OTHERS].sort());
  expect(of('ana').body).toContain('Parabéns, Ana!');
  expect(of('bia')).toMatchObject({ title: '🏆 Sede e Chicopee, campeãs de dezembro', body: 'Bia, o placar zerou e a corrida de janeiro começou. Toque para ver a festa.' });
  expect(of('sol').body).toBe('Sol, o placar zerou e a corrida de janeiro começou. Toque para ver a festa.');
});

test('quem somou pouco lê o total da igreja, e não "você somou 2 pontos"', async () => {
  await notice.send(leader, { now: NOON });
  expect(of('leo').body).toBe('Parabéns, Leo! Sua igreja fez 7.194 pontos. Toque para ver a festa.');
});

test('uma vez por mês: outro toque, ou dois ao mesmo tempo, não mandam de novo', async () => {
  const both = await Promise.allSettled([notice.send(leader, { all: true, now: NOON }), notice.send(leader, { all: true, now: NOON })]);
  expect(both.filter((r) => r.status === 'fulfilled').reduce((n, r) => n + r.value.people, 0)).toBe(7);
  await expect(notice.send(leader, { all: true, now: at(2, 15) })).rejects.toThrow('já foi enviado');
  await expect(notice.send(leader, { now: at(2, 15) })).rejects.toThrow('já foi enviado');
  expect(ids()).toEqual([...CHAMPIONS, ...OTHERS].sort());
});

test('mandou só para os campeões e depois para todos: os campeões não recebem duas vezes', async () => {
  await notice.send(leader, { now: NOON });
  expect(await notice.send(leader, { all: true, now: at(1, 18) })).toEqual({ people: 3 });
  expect(ids()).toEqual([...CHAMPIONS, ...OTHERS].sort());
});

test('só das 8h às 21h e só nos dias da festa; fora disso nada sai e o aviso continua por mandar', async () => {
  for (const now of [at(1, 7, 59), at(1, 21), at(2, 2)]) await expect(notice.send(leader, { all: true, now })).rejects.toThrow('das 8h às 21h');
  await expect(notice.send(leader, { all: true, now: at(4, 12) })).rejects.toThrow('3 primeiros dias');
  expect(phone).toHaveLength(0);
  expect(db.settings).toEqual({});
  await notice.send(leader, { now: at(3, 20, 59) });
  expect(ids()).toEqual(CHAMPIONS);
});

test('só a liderança manda e vê o botão', async () => {
  const ana = { id: 'ana', role: 'member', churchId: 'c1' };
  await expect(notice.send(ana, { all: true, now: NOON })).rejects.toThrow('Só o líder');
  expect(await notice.preview(ana, { now: NOON })).toBeNull();
  expect(await notice.preview({ id: 'x', role: 'leader', churchId: null }, { now: NOON })).toBeNull();
  expect(phone).toHaveLength(0);
});

test('antes de mandar, o líder vê o texto de cada grupo, quantos recebem e em quantos o celular toca', async () => {
  expect(await notice.preview(leader, { now: NOON })).toEqual({
    champions: { people: 4, phones: 3, sent: false, title: '🏆 Sede e Chicopee, campeãs de dezembro', body: 'Parabéns, (nome)! Você somou (os pontos dele) dos 7.194 pontos. Toque para ver a festa.' },
    others: { people: 3, phones: 3, sent: false, title: '🏆 Sede e Chicopee, campeãs de dezembro', body: '(nome), o placar zerou e a corrida de janeiro começou. Toque para ver a festa.' },
  });
  expect(phone).toHaveLength(0);
  await notice.send(leader, { now: NOON });
  expect(await notice.preview(leader, { now: NOON })).toMatchObject({ champions: { sent: true }, others: { sent: false } });
  expect(await notice.preview(leader, { now: at(4, 12) })).toBeNull();
});

test('o aviso cabe na tela bloqueada: título até 40 letras e texto até 90, nos dois idiomas', () => {
  const { inLang } = require('../src/shared/i18n');
  const fits = (t) => [...t.title].length <= 40 && [...t.body].length <= 90;
  for (const lang of ['pt', 'en']) {
    for (const [month, next] of [['2026-12', '2027-01'], ['2027-01', '2027-02'], ['2027-08', '2027-09']]) {
      const champ = { month, churches: ['Sede', 'Chicopee'], points: 17992 };
      const texts = inLang(lang, () => [notice.championText(champ, 'Maximiliano', '2.345'), notice.championText(champ, 'Maximiliano', ''), notice.otherText(champ, 'Maximiliano', next)]);
      expect(texts.filter((t) => !fits(t))).toEqual([]);
    }
  }
  expect(notice.championText({ month: '2027-01', churches: ['Waterbury'], points: 9100 }, 'Ana', '').title).toBe('🏆 Waterbury, campeã de janeiro');
});
