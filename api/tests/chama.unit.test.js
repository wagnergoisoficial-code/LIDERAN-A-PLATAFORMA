// Chama Viva: os testes pedidos (dupla, chama +1, Chamar, folga, apagar com recorde, menor e de fora)
// e a regra 11 (encerrar a dupla). Banco em memória que entende as consultas do serviço.
jest.mock('../src/config/database', () => {
  const tables = { user: [], flamePair: [], flameDay: [], flameMission: [], appSetting: [] };
  let seq = 0;
  const cmp = (value, cond) => {
    if (cond === null) return value === null || value === undefined;
    if (typeof cond !== 'object' || cond instanceof Date) return value === cond;
    return Object.entries(cond).every(([op, v]) => {
      if (op === 'in') return v.includes(value);
      if (op === 'notIn') return !v.includes(value);
      if (op === 'not') return v === null ? value !== null && value !== undefined : value !== v;
      if (op === 'gte') return value !== null && value !== undefined && value >= v;
      if (op === 'gt') return value !== null && value !== undefined && value > v;
      if (op === 'lte') return value !== null && value !== undefined && value <= v;
      if (op === 'lt') return value !== null && value !== undefined && value < v;
      throw new Error(`operador ${op}`);
    });
  };
  const match = (row, where = {}) => Object.entries(where).every(([k, v]) => {
    if (k === 'OR') return v.some((w) => match(row, w));
    if (k === 'AND') return v.every((w) => match(row, w));
    if (k.includes('_') && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every((f) => k.split('_').includes(f))) {
      return Object.entries(v).every(([f, val]) => row[f] === val);
    }
    return cmp(row[k] ?? null, v);
  });
  const users = () => tables.user;
  const pick = (u, select) => (u && select ? Object.fromEntries(Object.keys(select).map((k) => [k, u[k] ?? null])) : u ? { ...u } : null);
  const withInclude = (name, row, include) => {
    if (!row) return null;
    const out = { ...row };
    if (include?.inviter) out.inviter = pick(users().find((u) => u.id === row.inviterId), include.inviter.select);
    if (include?.invitee) out.invitee = pick(users().find((u) => u.id === row.inviteeId), include.invitee.select);
    if (include?._count) out._count = { claims: 0 };
    return out;
  };
  const dup = () => Object.assign(new Error('duplicado'), { code: 'P2002' });
  const uniques = { flameDay: ['pairId', 'day'], flameMission: ['userId', 'day'], appSetting: ['key'] };
  const model = (name) => ({
    findUnique: async ({ where, include, select }) => {
      const row = tables[name].find((r) => match(r, where));
      return select ? pick(row, select) : withInclude(name, row, include);
    },
    findFirst: async ({ where, include, select } = {}) => {
      const row = tables[name].find((r) => match(r, where));
      return select ? pick(row, select) : withInclude(name, row, include);
    },
    findMany: async ({ where, include, select, orderBy } = {}) => {
      let rows = tables[name].filter((r) => match(r, where));
      if (orderBy) {
        const [[field, dir]] = Object.entries(orderBy);
        rows = [...rows].sort((a, b) => (a[field] < b[field] ? -1 : a[field] > b[field] ? 1 : 0) * (dir === 'desc' ? -1 : 1));
      }
      return rows.map((r) => (select ? pick(r, select) : withInclude(name, r, include)));
    },
    create: async ({ data, include }) => {
      const keys = uniques[name];
      if (keys && tables[name].some((r) => keys.every((k) => r[k] === data[k]))) throw dup();
      const row = { id: `${name}${++seq}`, createdAt: new Date(), status: data.status, count: 0, record: 0, nudges: 0, verseAt: null, doneAt: null, ...data };
      tables[name].push(row);
      return withInclude(name, row, include);
    },
    upsert: async ({ where, create, update }) => {
      const row = tables[name].find((r) => match(r, where));
      if (row) { Object.assign(row, update); return { ...row }; }
      return model(name).create({ data: create });
    },
    update: async ({ where, data }) => {
      const row = tables[name].find((r) => match(r, where));
      if (!row) throw new Error(`${name} não encontrado`);
      for (const [k, v] of Object.entries(data)) row[k] = v && typeof v === 'object' && 'increment' in v ? (row[k] || 0) + v.increment : v;
      return { ...row };
    },
    updateMany: async ({ where, data }) => {
      const rows = tables[name].filter((r) => match(r, where));
      rows.forEach((r) => Object.assign(r, data));
      return { count: rows.length };
    },
  });
  const prisma = { tables };
  Object.keys(tables).forEach((name) => { prisma[name] = model(name); });
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/shared/utils/notifier', () => ({
  notifyChurch: jest.fn(async () => {}), notifyUser: jest.fn(async () => {}), notifyUsers: jest.fn(async () => {}), preview: (t) => t,
}));
// A pergunta do dia de cada pessoa: respondida ou não (o resto do serviço da pergunta tem os seus testes)
const mockAnswered = new Set();
jest.mock('../src/modules/engage/daily-question.service', () => ({
  today: jest.fn(async (user, now) => ({ myAnswer: mockAnswered.has(`${user.id}|${require('../src/modules/points/points.service').dayOf(now)}`) ? 1 : null })),
}));
jest.mock('../src/modules/points/points.service', () => {
  const real = jest.requireActual('../src/modules/points/points.service');
  return { ...real, award: jest.fn(async ({ action }) => ({ points: real.RULES[action].points })) };
});

const { getPrismaClient } = require('../src/config/database');
const { notifyUser, notifyUsers } = require('../src/shared/utils/notifier');
const points = require('../src/modules/points/points.service');
const conversationService = require('../src/modules/conversations/conversation.service');
const flame = require('../src/modules/flame/flame.service');

const { tables } = getPrismaClient();
// Meio-dia em Connecticut de cada dia de dezembro de 2026
const at = (day, hour = 12) => new Date(Date.UTC(2026, 11, day, hour + 5));
const member = (id, name, extra = {}) => ({ id, name, profileImage: null, churchId: 'c1', status: 'active', role: 'member', ...extra });
const ana = member('ana', 'Ana Souza');
const bia = member('bia', 'Bia Lima');
const caio = member('caio', 'Caio Rocha');
const leo = member('leo', 'Léo Menor', { birthDate: new Date('2012-03-01'), age: 14 });
const fora = member('fora', 'De Fora', { churchId: 'c2' });
const pai = member('pai', 'Pai do Léo', { role: 'guardian' });

// A missão completa do dia: versículo + pergunta
const mission = async (user, now) => {
  mockAnswered.add(`${user.id}|${points.dayOf(now)}`);
  return flame.readVerse(user, now);
};
const pairUp = async (a, b, now) => {
  const { id } = await flame.invite(a, b.id, now);
  await flame.accept(b, id, now);
  return id;
};

beforeEach(() => {
  Object.keys(tables).forEach((k) => { tables[k].length = 0; });
  tables.user.push(...[ana, bia, caio, leo, fora, pai].map((u) => ({ ...u })));
  mockAnswered.clear();
  jest.clearAllMocks();
  jest.restoreAllMocks();
  jest.spyOn(conversationService, 'assertNotBlocked').mockResolvedValue();
  jest.spyOn(conversationService, 'start').mockResolvedValue({ id: 'conv1' });
  jest.spyOn(conversationService, 'send').mockResolvedValue({ id: 'm1' });
});

test('1. dupla formada, os dois fazem a missão: a chama sobe 1 (e pontos para os dois)', async () => {
  await pairUp(ana, bia, at(16, 9));
  const half = await mission(ana, at(16, 10));
  expect(half).toMatchObject({ done: true });
  expect((await flame.state(ana, at(16, 10))).pair).toMatchObject({ count: 0, meDone: true, partnerDone: false, litToday: false });

  const second = await mission(bia, at(16, 11));
  expect(second).toMatchObject({ done: true, lit: true, count: 1 });
  const s = await flame.state(ana, at(16, 11));
  expect(s.pair).toMatchObject({ count: 1, record: 1, litToday: true, meDone: true, partnerDone: true });
  expect(points.award).toHaveBeenCalledWith(expect.objectContaining({ userId: 'ana', action: 'chama' }));
  expect(points.award).toHaveBeenCalledWith(expect.objectContaining({ userId: 'bia', action: 'chama' }));
  expect(notifyUser).toHaveBeenCalledWith('ana', expect.objectContaining({ title: '🔥 A chama subiu para 1!', push: true }));

  // No dia seguinte o dia 16 fica fechado como aceso e a contagem continua
  await mission(ana, at(17)); await mission(bia, at(17));
  expect((await flame.state(bia, at(17))).pair).toMatchObject({ count: 2, record: 2 });
  expect(tables.flameDay).toEqual([expect.objectContaining({ day: '2026-12-16', state: 'lit', count: 1 })]);
});

test('a missão só conta com as duas partes (versículo + pergunta), em qualquer ordem', async () => {
  await pairUp(ana, bia, at(16, 9));
  expect(await flame.readVerse(ana, at(16, 10))).toMatchObject({ verse: true, question: false, done: false });
  mockAnswered.add('ana|2026-12-16');
  expect(await flame.progress(ana, at(16, 10))).toMatchObject({ done: true });
  mockAnswered.add('bia|2026-12-16');
  expect(await flame.progress(bia, at(16, 10))).toMatchObject({ done: false, question: true, verse: false });
  expect(await flame.readVerse(bia, at(16, 11))).toMatchObject({ done: true, lit: true });
});

test('2. um faz e o outro não: "Chamar" manda aviso no PV e no celular', async () => {
  const id = await pairUp(ana, bia, at(16, 9));
  await expect(flame.nudge(ana, id, at(16, 10))).rejects.toThrow('Faça a sua missão primeiro');
  await mission(ana, at(16, 10));
  // 19h30 em Connecticut: faltam 4 horas para a meia-noite
  const r = await flame.nudge(ana, id, new Date(Date.UTC(2026, 11, 17, 0, 30)));
  expect(r).toMatchObject({ nudgesLeft: 2 });
  expect(conversationService.start).toHaveBeenCalledWith(ana, 'bia');
  expect(conversationService.send).toHaveBeenCalledWith(ana, 'conv1', expect.stringContaining('Salva a chama! 🔥 Faltam 4 horas'), { kind: 'chama' }, { push: false });
  expect(notifyUser).toHaveBeenCalledWith('bia', expect.objectContaining({ title: 'Salva a chama! 🔥 Faltam 4 horas', push: true, linkType: 'flame' }));
  expect((await flame.state(ana, at(16, 20))).pair).toMatchObject({ meDone: true, partnerDone: false, nudgesLeft: 2 });
  await flame.nudge(ana, id, at(16, 13)); await flame.nudge(ana, id, at(16, 14));
  await expect(flame.nudge(ana, id, at(16, 15))).rejects.toThrow('3 vezes');
});

test('aviso das 20h: só para as duplas em que ninguém fez, uma vez por dia', async () => {
  await pairUp(ana, bia, at(14, 9));
  await mission(ana, at(14)); await mission(bia, at(14));
  await pairUp(caio, leo, at(14, 9));
  expect(await flame.runReminders(at(15, 19))).toEqual({ skipped: 'cedo' });
  const r = await flame.runReminders(at(15, 20));
  expect(r).toEqual({ sent: 2 });
  // Ana e Bia têm 1 dia e ainda a folga: "vocês gastam a folga"; Caio e Léo nunca acenderam
  expect(notifyUsers).toHaveBeenCalledWith(['ana', 'bia'], expect.objectContaining({ title: '🔥 Ninguém fez a missão hoje', push: true }));
  expect(notifyUsers).toHaveBeenCalledWith(['caio', 'leo'], expect.objectContaining({ title: '🔥 A chama de vocês ainda não acendeu' }));
  expect(await flame.runReminders(at(15, 21))).toEqual({ skipped: 'feito' });
});

test('3. dia sem ninguém fazer usa a folga da semana: a chama não apaga', async () => {
  await pairUp(ana, bia, at(14, 9)); // segunda-feira
  await mission(ana, at(14)); await mission(bia, at(14));
  await mission(ana, at(15)); await mission(bia, at(15));
  // Dia 16 ninguém fez
  const s = await flame.state(ana, at(17));
  expect(s.pair).toMatchObject({ count: 2, out: null, graceLeft: false });
  expect(tables.flameDay.map((d) => [d.day, d.state])).toEqual([['2026-12-14', 'lit'], ['2026-12-15', 'lit'], ['2026-12-16', 'grace']]);
  await mission(ana, at(17)); await mission(bia, at(17));
  expect((await flame.state(bia, at(17))).pair.count).toBe(3);
});

test('4. segundo dia faltando na mesma semana: a chama apaga e o recorde fica guardado', async () => {
  await pairUp(ana, bia, at(14, 9));
  for (const d of [14, 15]) { await mission(ana, at(d)); await mission(bia, at(d)); }
  // 16: só a Ana (folga); 17: ninguém (apaga)
  await mission(ana, at(16));
  const s = await flame.state(ana, at(18));
  expect(s.pair).toMatchObject({ count: 0, record: 2, out: { day: '2026-12-17', count: 2 } });
  const pair = tables.flamePair[0];
  expect(pair).toMatchObject({ record: 2, outDay: '2026-12-17' });
  expect((await flame.profile(bia, 'ana', at(18))).best).toBe(2);

  // Reacender: começa do 1, o recorde continua 2
  await flame.relight(ana, pair.id, at(18));
  await mission(ana, at(18)); await mission(bia, at(18));
  expect((await flame.state(ana, at(18))).pair).toMatchObject({ count: 1, record: 2, out: null });
});

test('a folga é uma por semana (domingo a sábado): a semana seguinte tem folga nova', async () => {
  await pairUp(ana, bia, at(18, 9)); // sexta
  await mission(ana, at(18)); await mission(bia, at(18));
  // sábado 19: folga desta semana; domingo 20: semana nova, outra folga
  const s = await flame.state(ana, at(21));
  expect(tables.flameDay.map((d) => [d.day, d.state])).toEqual([['2026-12-18', 'lit'], ['2026-12-19', 'grace'], ['2026-12-20', 'grace']]);
  expect(s.pair).toMatchObject({ count: 1, out: null });
});

test('fazer a missão com a chama apagada reacende sozinho', async () => {
  await pairUp(ana, bia, at(14, 9));
  await mission(ana, at(14)); await mission(bia, at(14));
  expect((await flame.state(ana, at(17))).pair.out).toEqual({ day: '2026-12-16', count: 1 });
  await mission(ana, at(17));
  const r = await mission(bia, at(17));
  expect(r).toMatchObject({ lit: true, count: 1 });
  expect((await flame.state(ana, at(17))).pair).toMatchObject({ count: 1, record: 1, out: null });
});

test('marcos 7, 21, 40 e 100: pontos extras e selo no perfil dos dois', async () => {
  await pairUp(ana, bia, at(1, 9));
  for (let d = 1; d <= 7; d++) { await mission(ana, at(d)); await mission(bia, at(d)); }
  expect(points.award).toHaveBeenCalledWith(expect.objectContaining({ userId: 'ana', action: 'chama_7' }));
  expect(points.award).toHaveBeenCalledWith(expect.objectContaining({ userId: 'bia', action: 'chama_7' }));
  expect(await flame.profile(caio, 'bia', at(7))).toMatchObject({ best: 7, seals: [7], current: { count: 7, partner: { id: 'ana' } } });
});

test('5. menor de idade e gente de fora: nunca dupla com quem não é da comunidade', async () => {
  await expect(flame.invite(leo, 'fora', at(16))).rejects.toThrow('Só dá para formar dupla com alguém da sua comunidade');
  await expect(flame.invite(fora, 'leo', at(16))).rejects.toThrow();
  // Responsável (conta de pai/mãe) não entra
  await expect(flame.invite(leo, 'pai', at(16))).rejects.toThrow('não pode formar dupla');
  await expect(flame.invite(pai, 'leo', at(16))).rejects.toThrow('para os jovens');
  // Na mesma comunidade, com as regras de bloqueio
  await expect(flame.invite(leo, 'caio', at(16))).resolves.toHaveProperty('id');
  expect(conversationService.assertNotBlocked).toHaveBeenCalledWith('leo', 'caio');
  // A lista para convidar só tem gente da comunidade (sem responsáveis)
  const list = await flame.candidates(leo);
  expect(list.map((m) => m.id).sort()).toEqual(['ana', 'bia', 'caio']);
});

test('uma dupla ativa por pessoa; aceitar cancela os outros convites', async () => {
  const fromAna = await flame.invite(ana, 'caio', at(16));
  const fromBia = await flame.invite(bia, 'caio', at(16));
  await flame.accept(caio, fromAna.id, at(16));
  expect(tables.flamePair.find((p) => p.id === fromBia.id).status).toBe('canceled');
  await expect(flame.invite(bia, 'caio', at(16))).rejects.toThrow('já está numa dupla');
  await expect(flame.invite(ana, 'bia', at(16))).rejects.toThrow('Você já tem uma dupla');
  expect((await flame.candidates(bia)).find((m) => m.id === 'ana')).toMatchObject({ available: false, note: 'Já tem dupla' });
});

test('11. encerrar: qualquer um, o recorde fica, o outro recebe aviso simples e quem saiu só forma outra amanhã', async () => {
  const id = await pairUp(ana, bia, at(14, 9));
  for (const d of [14, 15]) { await mission(ana, at(d)); await mission(bia, at(d)); }
  await mission(ana, at(16)); await mission(bia, at(16));
  const r = await flame.end(ana, id, at(16, 18));
  expect(r).toEqual({ record: 3, cooldown: true });
  expect(notifyUser).toHaveBeenCalledWith('bia', expect.objectContaining({ title: 'A dupla foi encerrada' }));
  expect(notifyUser).not.toHaveBeenCalledWith('bia', expect.objectContaining({ push: true, title: 'A dupla foi encerrada' }));
  // A chama não passa para a dupla nova; o recorde fica no perfil dos dois
  expect((await flame.profile(caio, 'ana', at(16))).best).toBe(3);
  expect((await flame.profile(caio, 'bia', at(16))).best).toBe(3);
  // Quem saiu: amanhã. Quem ficou: já pode.
  await expect(flame.invite(ana, 'caio', at(16, 19))).rejects.toThrow('Amanhã já pode');
  const fromBia = await flame.invite(bia, 'caio', at(16, 19));
  await flame.accept(caio, fromBia.id, at(16, 19));
  expect((await flame.state(bia, at(16, 19))).pair).toMatchObject({ count: 0, partner: { id: 'caio' } });
  await expect(flame.invite(ana, 'leo', at(17))).resolves.toHaveProperty('id');
});

test('11. parceiro sumido 3 dias seguidos: pode trocar na hora', async () => {
  const id = await pairUp(ana, bia, at(10, 9));
  await mission(ana, at(10)); await mission(bia, at(10));
  for (const d of [11, 12, 13, 14]) await mission(ana, at(d));
  const s = await flame.state(ana, at(14));
  expect(s.pair).toMatchObject({ partnerAway: true, endCooldown: false });
  expect(await flame.end(ana, id, at(14))).toMatchObject({ cooldown: false });
  await expect(flame.invite(ana, 'caio', at(14))).resolves.toHaveProperty('id');
});

test('o dia é o da igreja: 23h30 em Connecticut ainda conta para o mesmo dia', async () => {
  await pairUp(ana, bia, at(16, 9));
  await mission(ana, at(16, 10));
  // 23h30 em Connecticut = 04h30 UTC do dia seguinte
  const late = new Date(Date.UTC(2026, 11, 17, 4, 30));
  expect(points.dayOf(late)).toBe('2026-12-16');
  expect(await mission(bia, late)).toMatchObject({ lit: true, count: 1 });
  expect(flame.hoursLeft(late)).toBe(0);
});

test('ranking das duplas com maior chama da comunidade', async () => {
  await pairUp(ana, bia, at(14, 9));
  await pairUp(caio, leo, at(15, 9));
  for (const d of [14, 15, 16]) { await mission(ana, at(d)); await mission(bia, at(d)); }
  for (const d of [15, 16]) { await mission(caio, at(d)); await mission(leo, at(d)); }
  const r = await flame.ranking(ana, at(16, 20));
  expect(r.map((x) => [x.people.map((p) => p.id).sort().join('+'), x.count])).toEqual([['ana+bia', 3], ['caio+leo', 2]]);
});

test('recusar e cancelar convites', async () => {
  const inv = await flame.invite(ana, 'bia', at(16));
  await flame.decline(bia, inv.id);
  expect(notifyUser).toHaveBeenLastCalledWith('ana', expect.objectContaining({ body: expect.stringContaining('não foi aceito') }));
  const again = await flame.invite(ana, 'bia', at(16));
  await flame.cancel(ana, again.id);
  await expect(flame.accept(bia, again.id, at(16))).rejects.toThrow('Convite não encontrado');
  expect((await flame.state(bia, at(16))).invites).toEqual([]);
});
