// Desafio do dia: sai às 6h, vale até as 21h, 30 pontos, conferência por tipo, agenda da liderança/Vértice e avisos
jest.mock('../src/config/database', () => {
  const t = { church: [], user: [], dailyChallenge: [], dailyChallengeEntry: [], directMessage: [], pointEvent: [] };
  let seq = 0;
  const val = (row, k) => row[k];
  const cmp = (v, c) => {
    if (c && typeof c === 'object' && !(c instanceof Date) && !Array.isArray(c)) {
      return Object.entries(c).every(([op, x]) => {
        if (op === 'not') return x === null ? v !== null && v !== undefined : v !== x;
        if (op === 'in') return x.includes(v);
        if (op === 'gte') return v >= x;
        if (op === 'lte') return v <= x;
        return false;
      });
    }
    return (v ?? null) === c;
  };
  const match = (name, row, where = {}) => Object.entries(where).every(([k, c]) => {
    if (k === 'OR') return c.some((w) => match(name, row, w));
    if (k === 'challengeId_userId') return row.challengeId === c.challengeId && row.userId === c.userId;
    if (k === 'churchId_day') return row.churchId === c.churchId && row.day === c.day;
    if (k === 'challenge') { const ch = t.dailyChallenge.find((x) => x.id === row.challengeId); return ch && match('dailyChallenge', ch, c); }
    if (k === 'conversation') return c.participants.some.userId === row.toId;
    return cmp(val(row, k), c);
  });
  const shape = (name, row, select, include) => {
    if (!row) return null;
    const out = { ...row };
    const extra = { ...(select || {}), ...(include || {}) };
    if (extra._count) out._count = { entries: t.dailyChallengeEntry.filter((e) => e.challengeId === row.id && e.doneAt).length };
    if (extra.challenge) out.challenge = t.dailyChallenge.find((x) => x.id === row.challengeId);
    if (extra.user) { const u = t.user.find((x) => x.id === row.userId); out.user = u ? { ...u, congregation: u.congregationId ? { name: u.congregationId } : null } : null; }
    if (extra.congregation) out.congregation = row.congregationId ? { name: row.congregationId } : null;
    return out;
  };
  const model = (name) => ({
    findUnique: async ({ where, select, include }) => shape(name, t[name].find((r) => match(name, r, where)), select, include),
    findFirst: async ({ where, select, include }) => shape(name, t[name].find((r) => match(name, r, where)), select, include),
    findMany: async ({ where, select, include, take } = {}) => t[name].filter((r) => match(name, r, where)).slice(0, take || 1e9).map((r) => shape(name, r, select, include)),
    count: async ({ where } = {}) => t[name].filter((r) => match(name, r, where)).length,
    create: async ({ data, include }) => {
      if (name === 'dailyChallenge' && t.dailyChallenge.some((r) => r.churchId === data.churchId && r.day === data.day)) throw Object.assign(new Error('dup'), { code: 'P2002' });
      if (name === 'dailyChallengeEntry' && t.dailyChallengeEntry.some((r) => r.challengeId === data.challengeId && r.userId === data.userId)) throw Object.assign(new Error('dup'), { code: 'P2002' });
      const row = { id: `${name}${++seq}`, pushedAt: null, remindedAt: null, doneAt: null, startedAt: null, note: null, createdById: null, ...data };
      t[name].push(row);
      return shape(name, row, null, include);
    },
    update: async ({ where, data, include }) => { const r = t[name].find((x) => match(name, x, where)); Object.assign(r, data); return shape(name, r, null, include); },
    updateMany: async ({ where, data }) => { const rows = t[name].filter((x) => match(name, x, where)); rows.forEach((r) => Object.assign(r, data)); return { count: rows.length }; },
    deleteMany: async ({ where }) => { const keep = t[name].filter((x) => !match(name, x, where)); const n = t[name].length - keep.length; t[name].splice(0, t[name].length, ...keep); return { count: n }; },
    delete: async ({ where }) => { const i = t[name].findIndex((x) => match(name, x, where)); t[name].splice(i, 1); },
  });
  const prisma = { t };
  Object.keys(t).forEach((n) => { prisma[n] = model(n); });
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/shared/utils/notifier', () => ({ notifyUsers: jest.fn(async () => {}) }));
jest.mock('../src/modules/points/points.service', () => {
  const real = jest.requireActual('../src/modules/points/points.service');
  return { dayOf: real.dayOf, RULES: real.RULES, award: jest.fn(async ({ action }) => ({ points: real.RULES[action].points })) };
});

const { getPrismaClient } = require('../src/config/database');
const challenge = require('../src/modules/engage/challenge.service');
const points = require('../src/modules/points/points.service');
const { notifyUsers } = require('../src/shared/utils/notifier');

const { t } = getPrismaClient();
// 23/12/2026 em Connecticut (inverno, UTC-5): hora h → Date
const at = (h, m = 0, day = 23) => new Date(Date.UTC(2026, 11, day, h + 5, m));
const person = (id, extra = {}) => ({ id, name: `${id[0].toUpperCase()}${id.slice(1)} Silva`, profileImage: null, churchId: 'c1', status: 'active', role: 'member', congregationId: 'wtb', ...extra });
const ana = person('ana');
const bia = person('bia', { congregationId: 'sede' });
const caio = person('caio');
const lider = person('lider', { role: 'leader' });
const pai = person('pai', { role: 'guardian' });

const set = (day, data) => t.dailyChallenge.push({ id: `ch-${day}`, churchId: 'c1', day, pushedAt: null, remindedAt: null, createdById: 'lider', text: null, minutes: null, ...data });

beforeEach(() => {
  Object.values(t).forEach((list) => list.splice(0));
  t.church.push({ id: 'c1', leaderID: 'lider' });
  t.user.push(ana, bia, caio, lider, pai);
  jest.clearAllMocks();
});

test('antes das 6h ainda não tem desafio; depois das 21h já terminou', async () => {
  expect(await challenge.today(ana, at(5, 59))).toMatchObject({ phase: 'cedo', points: 30 });
  await expect(challenge.complete(ana, { note: 'fiz' }, at(5, 59))).rejects.toThrow('sai às 6h');
  expect((await challenge.today(ana, at(6))).phase).toBe('aberto');
  await expect(challenge.complete(ana, { note: 'liguei sim' }, at(21, 1))).rejects.toThrow('já terminou');
});

test('sem agenda, vem do banco; desafio livre pede "como foi" e dá 30 pontos uma vez', async () => {
  set('2026-12-23', { kind: 'livre', title: 'Ligue para o seu líder' });
  const hoje = await challenge.today(ana, at(8));
  expect(hoje).toMatchObject({ kind: 'livre', title: 'Ligue para o seu líder', done: false, canTake: true });
  await expect(challenge.complete(ana, { note: 'ok' }, at(9))).rejects.toThrow('como foi');
  const done = await challenge.complete(ana, { note: 'Liguei, ele estava precisando de oração' }, at(9));
  expect(done).toMatchObject({ done: true, gained: 30, doneCount: 1, streak: 1 });
  expect(points.award).toHaveBeenCalledWith(expect.objectContaining({ userId: 'ana', action: 'desafio', day: '2026-12-23' }));
  await challenge.complete(ana, { note: 'de novo, de novo' }, at(10));
  expect(points.award).toHaveBeenCalledTimes(1);
  // Responsável não faz o desafio
  expect((await challenge.today(pai, at(9))).canTake).toBe(false);
  await expect(challenge.complete(pai, { note: 'fiz tudo' }, at(9))).rejects.toThrow('para os jovens');
});

test('mensagem: sorteia alguém de outra igreja e só vale depois de mandar pela Fourux', async () => {
  set('2026-12-23', { kind: 'mensagem', title: 'Mande uma mensagem de ânimo' });
  const hoje = await challenge.today(ana, at(8));
  expect(hoje.target).toMatchObject({ id: 'bia', congregation: 'sede' }); // a Ana é de Waterbury: sorteia alguém da Sede
  expect((await challenge.today(ana, at(12))).target.id).toBe('bia'); // a mesma pessoa o dia todo
  await expect(challenge.complete(ana, {}, at(9))).rejects.toThrow('Ainda não encontrei a sua mensagem');
  t.directMessage.push({ id: 'm0', senderId: 'ana', toId: 'bia', createdAt: at(5) }); // antes das 6h não conta
  await expect(challenge.complete(ana, {}, at(9))).rejects.toThrow('Ainda não encontrei');
  t.directMessage.push({ id: 'm1', senderId: 'ana', toId: 'bia', createdAt: at(8, 30) });
  expect(await challenge.complete(ana, {}, at(9))).toMatchObject({ done: true, gained: 30 });
});

test('oração: o cronômetro começa na Fourux e só cumpre depois dos minutos', async () => {
  set('2026-12-23', { kind: 'oracao', title: '15 minutos de oração', minutes: 15 });
  await expect(challenge.complete(ana, {}, at(10))).rejects.toThrow('Começar a orar');
  const started = await challenge.start(ana, at(10));
  expect(started.startedAt).toEqual(at(10));
  await challenge.start(ana, at(10, 5)); // tocar de novo não recomeça
  await expect(challenge.complete(ana, {}, at(10, 10))).rejects.toThrow('Faltam 5 minuto');
  expect(await challenge.complete(ana, {}, at(10, 15))).toMatchObject({ done: true });
});

test('Bíblia: vale depois de ler um capítulo até o fim no mesmo dia', async () => {
  set('2026-12-23', { kind: 'biblia', title: 'Leia um Salmo' });
  await expect(challenge.complete(ana, {}, at(11))).rejects.toThrow('Leia um capítulo');
  t.pointEvent.push({ userId: 'ana', action: 'biblia', day: '2026-12-23' });
  expect(await challenge.complete(ana, {}, at(11))).toMatchObject({ done: true });
});

test('7 dias seguidos dão o bônus', async () => {
  for (let d = 17; d <= 22; d++) {
    const day = `2026-12-${d}`;
    set(day, { kind: 'livre', title: 'Desafio antigo' });
    t.dailyChallengeEntry.push({ id: `e${d}`, challengeId: `ch-${day}`, userId: 'ana', doneAt: at(9, 0, d) });
  }
  set('2026-12-23', { kind: 'livre', title: 'Ligue para o seu pastor' });
  const done = await challenge.complete(ana, { note: 'Liguei e oramos juntos' }, at(9));
  expect(done.streak).toBe(7);
  expect(done.gained).toBe(30 + 20);
  expect(points.award).toHaveBeenCalledWith(expect.objectContaining({ action: 'desafio_7' }));
});

test('quem lança: a liderança e o Vértice; o jovem não. A liderança vê quem cumpriu e como foi', async () => {
  await expect(challenge.schedule(ana, { title: 'Meu desafio', kind: 'livre' }, at(8))).rejects.toThrow('Só a liderança e o Vértice');
  const vertice = { ...person('vera'), cargos: ['vertice'] };
  t.user.push(vertice);
  const amanha = await challenge.schedule(vertice, { day: '2026-12-24', kind: 'oracao', title: 'Ore pela sua família', minutes: 15 }, at(8));
  expect(amanha).toMatchObject({ day: '2026-12-24', kind: 'oracao', minutes: 15, isAuto: false });
  await expect(challenge.schedule(lider, { day: '2026-12-22', title: 'Ontem não dá' }, at(8))).rejects.toThrow('hoje ou um dia');
  await expect(challenge.schedule(lider, { kind: 'oracao', title: 'Ore muito tempo', minutes: 90 }, at(8))).rejects.toThrow('de 5 a 60');

  await challenge.schedule(lider, { kind: 'livre', title: 'Ligue para o seu líder', text: 'Pergunte como ele está.' }, at(8));
  await challenge.complete(bia, { note: 'Liguei para o Wagner, foi bênção' }, at(9));
  const view = await challenge.scheduled(lider, at(10));
  expect(view.challenges.map((c) => c.day).sort()).toEqual(['2026-12-23', '2026-12-24']);
  expect(view.doneToday).toEqual([expect.objectContaining({ id: 'bia', note: 'Liguei para o Wagner, foi bênção', congregation: 'sede' })]);
  await expect(challenge.schedule(lider, { kind: 'livre', title: 'Trocar o de hoje' }, at(11))).rejects.toThrow('já foi cumprido');
});

test('avisos: às 7h para todos (uma vez) e às 18h só para quem não cumpriu', async () => {
  set('2026-12-23', { kind: 'livre', title: 'Ligue para o seu líder' });
  await challenge.tick(at(6, 30));
  expect(notifyUsers).not.toHaveBeenCalled(); // 6h: aparece no feed, mas sem acordar ninguém
  await challenge.tick(at(7, 2));
  await challenge.tick(at(7, 7));
  expect(notifyUsers).toHaveBeenCalledTimes(1);
  expect(notifyUsers.mock.calls[0][0].sort()).toEqual(['ana', 'bia', 'caio', 'lider']);
  expect(notifyUsers.mock.calls[0][1]).toMatchObject({ push: true, title: '🔥 Desafio do dia: Ligue para o seu líder' });

  await challenge.complete(ana, { note: 'Liguei, foi muito bom' }, at(12));
  await challenge.tick(at(18, 1));
  await challenge.tick(at(18, 6));
  expect(notifyUsers).toHaveBeenCalledTimes(2);
  expect(notifyUsers.mock.calls[1][0].sort()).toEqual(['bia', 'caio', 'lider']);
  expect(notifyUsers.mock.calls[1][1].title).toContain('Faltam 3 horas');
});

// "Tentei, mas não consegui": 10 pontos, só no desafio livre (que a Fourux não confere)
test('livre: "Tentei, mas não consegui" dá 10 pontos, uma vez, e aparece para a liderança', async () => {
  set('2026-12-23', { kind: 'livre', title: 'Um dia sem reclamar' });
  expect(await challenge.today(ana, at(8))).toMatchObject({ canTry: true, triedPoints: 10, tried: false });
  await expect(challenge.complete(ana, { note: 'ok', tried: true }, at(20))).rejects.toThrow('como foi');
  const r = await challenge.complete(ana, { note: 'Tentei, mas reclamei do trânsito', tried: true }, at(20));
  expect(r).toMatchObject({ done: true, tried: true, gained: 10, doneCount: 0, triedCount: 1, streak: 1 });
  expect(points.award).toHaveBeenCalledWith(expect.objectContaining({ userId: 'ana', action: 'desafio_tentei' }));
  // depois de tentar, não dá para marcar "Cumpri" no mesmo dia
  await challenge.complete(ana, { note: 'agora consegui sim' }, at(20, 30));
  expect(points.award).toHaveBeenCalledTimes(1);
  // quem cumpriu continua com 30
  const b = await challenge.complete(bia, { note: 'Consegui o dia todo' }, at(20));
  expect(b).toMatchObject({ tried: false, gained: 30, doneCount: 1, triedCount: 1 });
  const painel = await challenge.scheduled(lider, at(20, 40));
  expect(painel.doneToday.map((d) => [d.id, d.tried])).toEqual([['ana', true], ['bia', false]]);
});

test('nos desafios que a Fourux confere sozinha não existe "tentei"', async () => {
  set('2026-12-23', { kind: 'biblia', title: 'Leia um capítulo' });
  expect((await challenge.today(ana, at(8))).canTry).toBe(false);
  await expect(challenge.complete(ana, { tried: true }, at(9))).rejects.toThrow('confere sozinha');
  expect(points.award).not.toHaveBeenCalled();
});

test('a regra de 10 pontos divide o limite do dia com a de 30 e conta no Meu dia', () => {
  const real = jest.requireActual('../src/modules/points/points.service');
  expect(real.RULES.desafio_tentei).toMatchObject({ points: 10, cap: 1, group: 'desafio' });
  expect(require('fs').readFileSync(require.resolve('../src/modules/points/day.service.js'), 'utf8')).toContain("actions: ['desafio', 'desafio_tentei']");
});
