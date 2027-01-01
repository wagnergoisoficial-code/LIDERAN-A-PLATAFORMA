// Chama Viva: os testes pedidos (dupla, chama +1, Chamar, folga, apagar com recorde, menor e de fora)
// a regra 11 (encerrar a dupla) e os grupos de até 4. Banco em memória que entende as consultas do serviço.
jest.mock('../src/config/database', () => {
  const tables = { user: [], flamePair: [], flameMember: [], flameDay: [], flameMission: [], appSetting: [] };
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
    if (k === 'members') return !tables.flameMember.some((m) => m.pairId === row.id); // members: { none: {} }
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
    if (include?.user) out.user = pick(users().find((u) => u.id === row.userId), include.user.select);
    if (include?.pair) { const p = tables.flamePair.find((x) => x.id === row.pairId); out.pair = withInclude('flamePair', p, include.pair.include); }
    if (include?.members) {
      out.members = tables.flameMember.filter((m) => m.pairId === row.id && match(m, include.members.where))
        .sort((a, b) => a.seat - b.seat).map((m) => withInclude('flameMember', m, include.members.include));
    }
    return out;
  };
  const dup = () => Object.assign(new Error('duplicado'), { code: 'P2002' });
  // Como no banco: uma chama por pessoa e um lugar por pessoa (vazio não conta)
  const checkMember = (row) => {
    const clash = (keys) => keys.every((k) => row[k] != null) && tables.flameMember.some((r) => r.id !== row.id && keys.every((k) => r[k] === row[k]));
    if (clash(['activeUserId']) || clash(['pairId', 'seat'])) throw dup();
  };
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
      const row = { id: `${name}${++seq}`, createdAt: new Date(), status: data.status, count: 0, record: 0, nudges: 0, base: 0, verseAt: null, doneAt: null, ...data };
      if (name === 'flameMember') checkMember(row);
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
      if (name === 'flameMember') checkMember({ ...row, ...data });
      for (const [k, v] of Object.entries(data)) row[k] = v && typeof v === 'object' && 'increment' in v ? (row[k] || 0) + v.increment : v;
      return { ...row };
    },
    updateMany: async ({ where, data }) => {
      const rows = tables[name].filter((r) => match(r, where));
      rows.forEach((r) => Object.assign(r, data));
      return { count: rows.length };
    },
  });
  const prisma = { tables, $transaction: async (ops) => Promise.all(ops) };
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
// Uma dupla de antes dos grupos, como a migração a deixa
const pairUp = async (a, b, now) => {
  const today = points.dayOf(now);
  const id = `dupla-${a.id}-${b.id}`;
  tables.flamePair.push({ id, churchId: 'c1', status: 'active', inviterId: a.id, inviteeId: b.id, runStart: today, evaluatedUntil: flame.addDays(today, -1), acceptedAt: now, createdAt: now, count: 0, record: 0, outDay: null });
  [a, b].forEach((u, i) => tables.flameMember.push({ id: `fm-${id}-${i + 1}`, pairId: id, userId: u.id, activeUserId: u.id, status: 'active', seat: i + 1, fromDay: today, base: 0, record: 0, joinedAt: now, createdAt: now }));
  return id;
};
/** Um grupo novo: convites e aceites. A chama começa com o primeiro que aceita; os outros entram no mesmo dia. */
const group = async (people, day) => {
  const invites = [];
  for (const p of people.slice(1)) invites.push([p, (await flame.invite(people[0], p.id, at(day, 9))).id]);
  for (const [p, id] of invites) await flame.accept(p, id, at(day, 9));
  return tables.flamePair.find((x) => x.status === 'active' || x.status === 'forming').id;
};
// Uma dupla antiga que já chamou mais uma pessoa
const trio = async ([a, b, c], day) => { const id = await pairUp(a, b, at(day, 9)); await join(a, c, at(day, 9)); return id; };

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
  await expect(flame.invite(leo, 'fora', at(16))).rejects.toThrow('Só dá para convidar alguém da sua comunidade');
  await expect(flame.invite(fora, 'leo', at(16))).rejects.toThrow();
  // Responsável (conta de pai/mãe) não entra
  await expect(flame.invite(leo, 'pai', at(16))).rejects.toThrow('não pode entrar na Chama Viva');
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
  await expect(flame.invite(bia, 'caio', at(16))).rejects.toThrow('Caio já está numa chama com lugar. Peça um convite');
  expect((await flame.candidates(bia)).find((m) => m.id === 'ana')).toMatchObject({ available: false, note: 'Já está numa chama' });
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
  expect((await flame.state(bia, at(16, 19))).pair).toMatchObject({ forming: false, count: 0, partner: { id: 'caio' } });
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

/* ─── Grupos de 4 ────────────────────────────────────────── */
const all = async (people, day) => { for (const p of people) await mission(p, at(day)); };
const join = async (from, who, now) => { const { id } = await flame.invite(from, who.id, now); await flame.accept(who, id, now); };
const pairOf = async (who, day, hour) => (await flame.state(who, at(day, hour))).pair;

test('grupo de 4: a chama só sobe quando os quatro fazem, com pontos para cada um', async () => {
  await group([ana, bia, caio, leo], 14);
  await all([ana, bia, caio], 14);
  expect(await pairOf(ana, 14)).toMatchObject({ count: 0, litToday: false, seatsLeft: 0 });
  expect(points.award).not.toHaveBeenCalled();
  expect(await mission(leo, at(14))).toMatchObject({ lit: true, count: 1 });
  expect(points.award.mock.calls.map(([a]) => [a.userId, a.action])).toEqual([['ana', 'chama'], ['bia', 'chama'], ['caio', 'chama'], ['leo', 'chama']]);
  const p = await pairOf(caio, 14);
  expect(p.people.map((x) => x.id)).toEqual(['caio', 'ana', 'bia', 'leo']);
  expect(p).toMatchObject({ count: 1, litToday: true });
});

test('nunca passa de 4, nem com convites à espera nem com dois a aceitar', async () => {
  const eva = member('eva', 'Eva'); const rui = member('rui', 'Rui');
  tables.user.push({ ...eva }, { ...rui });
  await trio([ana, bia, caio], 14);
  const a = await flame.invite(ana, 'leo', at(14));
  await expect(flame.invite(bia, 'eva', at(14))).rejects.toThrow('convites para todos os lugares');
  // Um convite a mais (dois mandados no mesmo segundo): quem aceita por último fica de fora
  tables.flameMember.push({ id: 'extra', pairId: tables.flamePair[0].id, userId: 'eva', status: 'invited', invitedById: 'bia', base: 0, record: 0 });
  await flame.accept(eva, 'extra', at(14));
  await expect(flame.accept(leo, a.id, at(14))).rejects.toThrow('completo');
  await expect(flame.invite(ana, 'rui', at(14))).rejects.toThrow('já tem 4 pessoas');
  expect((await pairOf(ana, 14)).people).toHaveLength(4);
});

test('grupo: cada um tem a sua folga; a segunda falta da mesma pessoa apaga', async () => {
  await group([ana, bia, caio, leo], 14); // segunda-feira
  await all([ana, bia, caio, leo], 14);
  await all([ana, bia, caio], 15); // falta o Léo
  await all([ana, bia, leo], 16); // falta o Caio
  await all([ana, leo, caio], 17); // falta a Bia
  const p = await pairOf(ana, 18);
  expect(p).toMatchObject({ count: 1, out: null, graceLeft: true, atRisk: ['bia', 'caio', 'leo'] });
  expect((await pairOf(leo, 18)).graceLeft).toBe(false);
  await all([ana, bia, caio], 18); // o Léo falta outra vez
  expect(await pairOf(ana, 19)).toMatchObject({ count: 0, record: 1, out: { day: '2026-12-18', count: 1 } });
});

test('na dupla nada muda: uma folga para os dois', async () => {
  await pairUp(ana, bia, at(14, 9));
  await all([ana, bia], 14);
  await all([ana], 15);
  await all([bia], 16);
  expect((await pairOf(ana, 17)).out).toEqual({ day: '2026-12-16', count: 1 });
});

test('quem entra com a chama acesa conta no dia seguinte e ganha os marcos dos seus próprios dias', async () => {
  const id = await pairUp(ana, bia, at(1, 9));
  for (let d = 1; d <= 6; d += 1) await all([ana, bia], d);
  await join(bia, caio, at(6, 18));
  expect(await pairOf(caio, 6, 18)).toMatchObject({ count: 6, litToday: true, people: [{ id: 'caio', counts: false }, { id: 'ana' }, { id: 'bia' }] });
  points.award.mockClear();
  for (let d = 7; d <= 13; d += 1) await all([ana, bia, caio], d);
  const marks = points.award.mock.calls.map(([a]) => a).filter((a) => a.action === 'chama_7').map((a) => [a.userId, points.dayOf(a.now)]);
  expect(marks).toEqual([['ana', '2026-12-07'], ['bia', '2026-12-07'], ['caio', '2026-12-13']]);
  expect(await flame.profile(ana, 'caio', at(13))).toMatchObject({ best: 7, seals: [7], current: { count: 7 } });
  expect(await flame.profile(ana, 'bia', at(13))).toMatchObject({ best: 13, current: { count: 13 } });
  expect(tables.flamePair.find((p) => p.id === id).record).toBe(13);
});

test('a missão de quem entrou hoje não muda a chama de hoje', async () => {
  await pairUp(ana, bia, at(14, 9));
  await all([ana, bia], 14);
  await join(ana, caio, at(14, 15));
  expect(await mission(caio, at(14, 16))).toEqual({ verse: true, question: true, done: true });
  expect(points.award).toHaveBeenCalledTimes(2);
  // E se não fizer hoje, ninguém perde nada: o dia 14 fica aceso
  expect(await pairOf(bia, 15)).toMatchObject({ count: 1, out: null });
});

test('a chama começa com o primeiro amigo que aceita, e a missão feita nesse dia já conta; cabem mais dois', async () => {
  const ids = [];
  for (const p of [bia, caio, leo]) ids.push((await flame.invite(ana, p.id, at(14))).id);
  expect(notifyUser).toHaveBeenCalledWith('bia', expect.objectContaining({ title: '🔥 Ana Souza te chamou para a Chama Viva', push: true }));
  await all([ana, bia], 14);
  expect(await flame.accept(bia, ids[0], at(14, 15))).toMatchObject({ started: true });
  // Um aviso só, para quem convidou
  expect(notifyUser).toHaveBeenCalledWith('ana', expect.objectContaining({ title: '🔥 Bia aceitou! A chama começa hoje', push: true }));
  expect(notifyUsers).not.toHaveBeenCalled();
  expect(await pairOf(ana, 14)).toMatchObject({ forming: false, count: 1, litToday: true, since: '2026-12-14', seatsLeft: 0 });
  expect(points.award).toHaveBeenCalledTimes(2);
  // O terceiro entra com a chama acesa: conta amanhã, e a chama não volta ao zero
  await all([ana, bia], 15);
  await flame.accept(caio, ids[1], at(16));
  await all([ana, bia], 16);
  expect(await pairOf(caio, 16)).toMatchObject({ count: 3, litToday: true });
  await all([ana, bia], 17);
  expect(await pairOf(ana, 17)).toMatchObject({ litToday: false });
  await all([caio], 17);
  expect(await pairOf(ana, 17)).toMatchObject({ count: 4, litToday: true });
});

test('grupo que ficou à espera do quarto (regra de 29/12): a chama começa quando alguém dele abre a Fourux, uma vez só', async () => {
  tables.flamePair.push({ id: 'espera', churchId: 'c1', status: 'forming', inviterId: 'ana', inviteeId: 'bia', runStart: null, evaluatedUntil: null, acceptedAt: null, createdAt: at(12), count: 0, record: 0, outDay: null });
  [ana, bia, caio].forEach((u, i) => tables.flameMember.push({ id: `fe-${i + 1}`, pairId: 'espera', userId: u.id, activeUserId: u.id, status: 'active', seat: i + 1, fromDay: null, base: 0, record: 0, joinedAt: at(12), createdAt: at(12) }));
  expect(await pairOf(caio, 14)).toMatchObject({ forming: false, count: 0, since: '2026-12-14', seatsLeft: 1 });
  expect(await pairOf(ana, 14)).toMatchObject({ forming: false });
  expect(notifyUsers).toHaveBeenCalledTimes(1);
  expect(notifyUsers).toHaveBeenCalledWith(['ana', 'bia', 'caio'], expect.objectContaining({ title: '🔥 A chama de vocês começa hoje' }));
  await all([ana, bia, caio], 14);
  expect(await pairOf(bia, 14)).toMatchObject({ count: 1, litToday: true });
});

test('a chama que começa sozinha de noite fica no sininho: o celular só toca das 8h às 21h', async () => {
  for (const [hour, push] of [[23, false], [7, false], [8, true], [20, true], [21, false]]) {
    tables.flamePair.length = 0; tables.flameMember.length = 0; notifyUsers.mockClear();
    tables.flamePair.push({ id: 'espera', churchId: 'c1', status: 'forming', inviterId: 'ana', inviteeId: 'bia', runStart: null, evaluatedUntil: null, acceptedAt: null, createdAt: at(12), count: 0, record: 0, outDay: null });
    [ana, bia].forEach((u, i) => tables.flameMember.push({ id: `fe-${i + 1}`, pairId: 'espera', userId: u.id, activeUserId: u.id, status: 'active', seat: i + 1, fromDay: null, base: 0, record: 0, joinedAt: at(12), createdAt: at(12) }));
    await flame.state(ana, at(14, hour));
    expect([hour, notifyUsers.mock.calls.map((c) => c[1].push)]).toEqual([hour, [push]]);
  }
});

test('o primeiro dia do grupo não gasta folga de ninguém', async () => {
  await group([ana, bia, caio, leo], 14);
  await all([ana], 14); // o grupo completou-se tarde e nem todos fizeram
  await all([ana, bia, caio], 15); // o Léo gasta a folga dele
  expect(await pairOf(leo, 16)).toMatchObject({ count: 0, out: null, graceLeft: false });
  expect((await pairOf(bia, 16)).graceLeft).toBe(true);
});

test('encerrar no próprio dia: quem ficou já pode chamar outra pessoa; quem saiu, amanhã', async () => {
  const b = await flame.invite(ana, 'bia', at(14));
  await flame.accept(bia, b.id, at(14));
  const { id } = await pairOf(bia, 14);
  expect(await flame.end(bia, id, at(14))).toEqual({ record: 0, cooldown: true });
  expect((await flame.state(ana, at(14))).pair).toBe(null);
  await expect(flame.invite(ana, 'caio', at(14))).resolves.toHaveProperty('id');
  await expect(flame.invite(bia, 'leo', at(14))).rejects.toThrow('Amanhã já pode');
});

test('grupo de 4 com um lugar vago continua, e quem ocupa o lugar conta amanhã', async () => {
  const eva = member('eva', 'Eva'); tables.user.push({ ...eva });
  const id = await group([ana, bia, caio, leo], 14);
  await all([ana, bia, caio, leo], 14);
  await flame.end(leo, id, at(15));
  await all([ana, bia, caio], 15);
  expect(await pairOf(ana, 15)).toMatchObject({ count: 2, seatsLeft: 1, forming: false });
  await join(ana, eva, at(15, 20));
  expect((await pairOf(ana, 16)).people.map((p) => [p.id, p.counts])).toEqual([['ana', true], ['bia', true], ['caio', true], ['eva', true]]);
  expect(await pairOf(ana, 16)).toMatchObject({ count: 2, out: null, seatsLeft: 0 });
});

test('sair do grupo: a chama e o recorde continuam com quem fica; quem saiu volta amanhã', async () => {
  const id = await trio([ana, bia, caio], 14);
  await all([ana, bia, caio], 14); await all([ana, bia, caio], 15);
  // Sai a Ana, que tinha criado a chama
  expect(await flame.end(ana, id, at(16))).toEqual({ record: 2, cooldown: true, left: true });
  expect(tables.flamePair.find((p) => p.id === id)).toMatchObject({ status: 'active', count: 2 });
  expect([tables.flamePair[0].inviterId, tables.flamePair[0].inviteeId].sort()).toEqual(['bia', 'caio']);
  await all([bia, caio], 16);
  expect(await pairOf(bia, 16)).toMatchObject({ count: 3, record: 3, people: [{ id: 'bia' }, { id: 'caio' }] });
  expect(await flame.profile(bia, 'ana', at(16))).toMatchObject({ best: 2, current: null });
  await expect(flame.invite(ana, 'leo', at(16))).rejects.toThrow('Amanhã já pode');
  await expect(flame.invite(ana, 'leo', at(17))).resolves.toHaveProperty('id');
});

test('só faltava quem saiu: a chama sobe na hora para os outros', async () => {
  const id = await trio([ana, bia, caio], 14);
  await all([ana, bia], 14);
  await flame.end(caio, id, at(14, 20));
  expect(points.award.mock.calls.map(([a]) => a.userId)).toEqual(['ana', 'bia']);
  expect(await pairOf(ana, 14, 20)).toMatchObject({ count: 1, litToday: true });
});

test('tirar do grupo: só quem está há 3 dias sem a missão', async () => {
  const id = await trio([ana, bia, caio], 7);
  await all([ana, bia, caio], 7);
  await expect(flame.remove(ana, id, 'caio', at(8))).rejects.toThrow('há 3 dias');
  for (const d of [8, 9, 10]) await all([ana, bia], d);
  expect((await pairOf(ana, 11)).people.find((p) => p.id === 'caio').away).toBe(true);
  await flame.remove(ana, id, 'caio', at(11));
  expect((await pairOf(ana, 11)).people.map((p) => p.id)).toEqual(['ana', 'bia']);
  // Quem foi tirado não espera até amanhã
  await expect(flame.invite(caio, 'leo', at(11))).resolves.toHaveProperty('id');
  await expect(flame.remove(ana, id, 'bia', at(11))).rejects.toThrow('não encontrada');
});

test('três convites de uma vez: o primeiro abre o grupo, os outros passam para o grupo com o mesmo convite', async () => {
  const [b, c, l] = [await flame.invite(ana, 'bia', at(14)), await flame.invite(ana, 'caio', at(14)), await flame.invite(ana, 'leo', at(14))];
  expect((await flame.state(ana, at(14))).waiting.map((w) => w.to.id)).toEqual(['bia', 'caio', 'leo']);
  await flame.accept(caio, c.id, at(14));
  expect((await flame.state(bia, at(14))).invites).toMatchObject([{ id: b.id, from: { id: 'ana' }, with: [{ id: 'caio' }] }]);
  await flame.accept(bia, b.id, at(14));
  await flame.decline(leo, l.id);
  const p = await pairOf(ana, 14);
  expect(p.people.map((x) => x.id)).toEqual(['ana', 'caio', 'bia']);
  expect(p).toMatchObject({ forming: false, invited: [], seatsLeft: 1 });
});

test('bloqueio com qualquer pessoa do grupo impede a entrada; convite só para quem é da comunidade', async () => {
  await pairUp(ana, bia, at(14, 9));
  conversationService.assertNotBlocked.mockImplementation(async (a, b) => {
    if ([a, b].sort().join() === 'bia,caio') throw new (require('../src/shared/errors/AppError').ForbiddenError)('bloqueado');
  });
  await expect(flame.invite(ana, 'caio', at(14))).rejects.toThrow('Caio não pode entrar neste grupo');
  await expect(flame.invite(ana, 'fora', at(14))).rejects.toThrow('da sua comunidade');
  await expect(flame.invite(ana, 'pai', at(14))).rejects.toThrow();
});

test('"Chamar" no grupo avisa todos os que faltam com um toque', async () => {
  const id = await group([ana, bia, caio, leo], 14);
  await all([ana, bia], 14);
  expect(await flame.nudge(ana, id, at(14))).toMatchObject({ nudgesLeft: 2 });
  expect(conversationService.start.mock.calls.map(([, to]) => to)).toEqual(['caio', 'leo']);
});

test('aviso das 20h no grupo: vai para quem falta, mesmo que os outros já tenham feito', async () => {
  await group([ana, bia, caio, leo], 14);
  await all([ana, bia, caio, leo], 14);
  await all([ana, bia, caio], 15);
  expect(await flame.runReminders(at(15, 20))).toEqual({ sent: 1 });
  expect(notifyUsers).toHaveBeenLastCalledWith(['leo'], expect.objectContaining({ title: '🔥 Falta você na chama de hoje', push: true }));
  // No dia seguinte o Léo já não tem folga: a chama apaga se ele faltar
  await all([ana, bia, caio], 16);
  await flame.runReminders(at(16, 20));
  expect(notifyUsers).toHaveBeenLastCalledWith(['leo'], expect.objectContaining({ title: '🔥 A chama de vocês apaga à meia-noite' }));
});

test('dupla da versão anterior, ainda sem a lista de membros: continua igual', async () => {
  tables.flamePair.push({ id: 'velha', status: 'active', churchId: 'c1', inviterId: 'ana', inviteeId: 'bia', runStart: '2026-12-01', evaluatedUntil: '2026-12-13', count: 12, record: 15, outDay: null, acceptedAt: at(1), createdAt: at(1) });
  await all([ana, bia], 14);
  expect(await pairOf(bia, 14)).toMatchObject({ id: 'velha', count: 13, record: 15 });
  expect((await flame.profile(caio, 'ana', at(14))).best).toBe(15);
  expect(tables.flameMember.map((m) => [m.userId, m.seat, m.status])).toEqual([['ana', 1, 'active'], ['bia', 2, 'active']]);
});

test('conta apagada ou fora da comunidade: o grupo continua sem essa pessoa', async () => {
  await trio([ana, bia, caio], 14);
  await all([ana, bia, caio], 14);
  await flame.leaveGroupOf('ana', at(15));
  expect(await pairOf(bia, 15)).toMatchObject({ count: 1, people: [{ id: 'bia' }, { id: 'caio' }] });
  expect(tables.flamePair[0]).not.toMatchObject({ inviterId: 'ana' });
  // Numa dupla não faz nada (como sempre foi)
  await flame.leaveGroupOf('bia', at(15));
  expect(tables.flamePair[0].status).toBe('active');
});
