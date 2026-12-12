// "Precisa conversar?": lista de conselheiros, pedido no PV, aviso e o relatório do líder (só números)
jest.mock('../src/config/database', () => {
  const db = { church: { id: 'c1', leaderID: 'lider' }, users: [], requests: [] };
  const pick = (u, select) => (select ? Object.fromEntries(Object.keys(select).map((k) => [k, u[k] ?? null])) : { ...u });
  const prisma = {
    db,
    church: { findUnique: async () => ({ ...db.church }) },
    user: {
      findMany: async ({ where, select }) => db.users.filter((u) =>
        (!where.churchId || u.churchId === where.churchId)
        && (where.counselor === undefined || u.counselor === where.counselor)
        && (!where.status || u.status === where.status)
        && (!where.id?.not || u.id !== where.id.not)
        && (!where.id?.in || where.id.in.includes(u.id))).sort((a, b) => a.name.localeCompare(b.name)).map((u) => pick(u, select)),
      findUnique: async ({ where, select }) => { const u = db.users.find((x) => x.id === where.id); return u ? pick(u, select) : null; },
      update: async ({ where, data }) => Object.assign(db.users.find((x) => x.id === where.id), data),
    },
    counselRequest: {
      create: async ({ data }) => { const r = { id: `r${db.requests.length + 1}`, createdAt: new Date(), answeredAt: null, ...data }; db.requests.push(r); return r; },
      findMany: async ({ where }) => db.requests.filter((r) => r.churchId === where.churchId && r.createdAt >= where.createdAt.gte && r.createdAt < where.createdAt.lt),
    },
  };
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/shared/utils/notifier', () => ({
  notifyChurch: jest.fn(async () => {}), notifyUser: jest.fn(async () => {}), notifyUsers: jest.fn(async () => {}), preview: (t) => t,
}));

const { getPrismaClient } = require('../src/config/database');
const { notifyUser } = require('../src/shared/utils/notifier');
const conversationService = require('../src/modules/conversations/conversation.service');
const counsel = require('../src/modules/counsel/counsel.service');

const db = getPrismaClient().db;
const member = (id, name, extra = {}) => ({ id, name, churchId: 'c1', status: 'active', role: 'member', counselor: false, ...extra });
const lider = member('lider', 'Wagner Gois', { role: 'leader', counselor: true });
const josue = member('josue', 'Pastor Josué', { counselor: true, cargoTitle: 'pastor' });
const dani = member('dani', 'Dani Gois', { counselor: true, cargoTitle: 'ester_coord' });
const ana = member('ana', 'Ana Souza');
const outro = member('outro', 'De Fora', { churchId: 'c2', counselor: true });
const HOUR = 60 * 60 * 1000;

beforeEach(() => {
  db.users = [lider, josue, dani, ana, outro].map((u) => ({ ...u }));
  db.requests = [];
  notifyUser.mockClear();
  jest.restoreAllMocks();
  jest.spyOn(conversationService, 'start').mockResolvedValue({ id: 'conv1' });
  jest.spyOn(conversationService, 'send').mockResolvedValue({ id: 'm1' });
});

test('o jovem vê só os conselheiros da comunidade (e não a si mesmo)', async () => {
  const list = await counsel.counselors(ana);
  expect(list.map((c) => [c.name, c.title])).toEqual([['Dani Gois', 'Coordenadora do Projeto Ester'], ['Pastor Josué', 'Pastor'], ['Wagner Gois', null]]);
  expect((await counsel.counselors(lider)).map((c) => c.id)).not.toContain('lider');
});

test('pedir conversa: vai para o PV, guarda o pedido e avisa o conselheiro', async () => {
  const r = await counsel.ask(ana, { counselorId: 'josue', content: 'Oi pastor, posso falar com o senhor?' });
  expect(r).toEqual({ conversationId: 'conv1' });
  expect(conversationService.start).toHaveBeenCalledWith(ana, 'josue');
  expect(conversationService.send).toHaveBeenCalledWith(ana, 'conv1', 'Oi pastor, posso falar com o senhor?', {}, { push: false });
  expect(db.requests).toMatchObject([{ youthId: 'ana', counselorId: 'josue', conversationId: 'conv1', churchId: 'c1' }]);
  expect(notifyUser).toHaveBeenCalledWith('josue', expect.objectContaining({ title: '💬 Ana Souza precisa conversar com você', linkType: 'conversation', linkId: 'conv1' }));
});

test('só para quem está na lista, da mesma comunidade; mensagem vazia é recusada', async () => {
  await expect(counsel.ask(ana, { counselorId: 'outro', content: 'oi' })).rejects.toThrow('Escolha uma das pessoas da lista');
  await expect(counsel.ask(dani, { counselorId: 'ana', content: 'oi' })).rejects.toThrow('Escolha uma das pessoas da lista');
  await expect(counsel.ask(ana, { counselorId: 'josue', content: ' ' })).rejects.toThrow('pode ser só um oi');
  expect(db.requests).toHaveLength(0);
});

test('só o líder monta a lista', async () => {
  await expect(counsel.setCounselor(ana, 'dani', false)).rejects.toThrow('Só o líder');
  const list = await counsel.setCounselor(lider, 'ana', true);
  expect(list.map((c) => c.id)).toContain('ana');
  const after = await counsel.setCounselor(lider, 'josue', false);
  expect(after.map((c) => c.id)).not.toContain('josue');
  await expect(counsel.setCounselor(lider, 'outro', true)).rejects.toThrow('Membro não encontrado');
});

test('relatório do trimestre: recebidas, respondidas em até 24 h, depois e sem resposta (sem nomes de quem pediu)', async () => {
  const now = new Date(Date.UTC(2026, 11, 11, 15));
  const at = (d) => new Date(Date.UTC(2026, 11, d, 15));
  db.requests = [
    { churchId: 'c1', youthId: 'ana', counselorId: 'josue', createdAt: at(1), answeredAt: new Date(at(1).getTime() + 2 * HOUR) },
    { churchId: 'c1', youthId: 'ana', counselorId: 'josue', createdAt: at(3), answeredAt: new Date(at(3).getTime() + 30 * HOUR) },
    { churchId: 'c1', youthId: 'ana', counselorId: 'dani', createdAt: at(5), answeredAt: null },
    // Trimestre passado: não conta
    { churchId: 'c1', youthId: 'ana', counselorId: 'dani', createdAt: new Date(Date.UTC(2026, 8, 20, 15)), answeredAt: null },
  ];
  const r = await counsel.report(lider, { now });
  expect(r).toMatchObject({ quarter: '2026-Q4', previous: '2026-Q3', next: null });
  const row = (id) => r.rows.find((x) => x.id === id);
  expect(row('josue')).toMatchObject({ received: 2, onTime: 1, late: 1, waiting: 0, averageHours: 16 });
  expect(row('dani')).toMatchObject({ received: 1, onTime: 0, waiting: 1, averageHours: null });
  expect(row('lider')).toMatchObject({ received: 0 });
  expect(JSON.stringify(r)).not.toContain('ana');
  const before = await counsel.report(lider, { now, quarter: '2026-Q3' });
  expect(before.rows.find((x) => x.id === 'dani')).toMatchObject({ received: 1, waiting: 1 });
  expect(before.next).toBe('2026-Q4');
  await expect(counsel.report(dani, { now })).rejects.toThrow('Só o líder');
});

test('a primeira resposta do conselheiro no PV marca o pedido como respondido', async () => {
  jest.restoreAllMocks();
  const calls = [];
  // O serviço do PV usa a mesma base: junta só o que o send precisa
  const base = getPrismaClient();
  Object.assign(base, {
    $transaction: async (list) => list,
    directMessage: { create: () => ({ id: 'm2', content: 'Claro!', createdAt: new Date(), senderId: 'josue', sender: { id: 'josue', name: 'Pastor Josué' } }) },
    conversation: { update: () => ({}) },
    conversationParticipant: { update: () => ({}) },
  });
  base.counselRequest.updateMany = async (args) => { calls.push(args); return { count: 1 }; };
  jest.spyOn(conversationService, 'findForParticipant').mockResolvedValue({ participants: [{ userId: 'josue', user: { id: 'josue' } }, { userId: 'ana', user: { id: 'ana', status: 'active' } }] });
  jest.spyOn(conversationService, 'assertNotBlocked').mockResolvedValue();
  await conversationService.send(josue, 'conv1', 'Claro!');
  expect(calls).toEqual([{ where: { conversationId: 'conv1', counselorId: 'josue', answeredAt: null }, data: { answeredAt: expect.any(Date) } }]);
});
