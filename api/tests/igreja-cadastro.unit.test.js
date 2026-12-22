// "De qual igreja você é?" no cadastro: pelo link de convite e pelo QR de uma chamada geral.
// Assim os pontos do jovem já contam para a igreja certa (Sede, Waterbury, Chicopee…).
jest.mock('../src/config/database', () => {
  const created = [];
  const church = { id: 'c1', name: 'UMADBRÁS-CT', inviteCode: 'convite123', leaderID: 'lider' };
  const leader = { id: 'lider', role: 'leader', churchId: 'c1', leaderVerifiedAt: new Date() };
  const congregations = [{ id: 'sede', name: 'UMADBRÁS Sede' }, { id: 'wtb', name: 'UMADBRÁS Waterbury' }];
  const prisma = {
    created,
    congregations,
    church: { findUnique: jest.fn(async ({ where }) => ((where.inviteCode === church.inviteCode || where.id === church.id) ? church : null)) },
    congregation: { findMany: jest.fn(async ({ where }) => (where.churchId === 'c1' ? congregations : [])) },
    user: {
      findUnique: jest.fn(async ({ where }) => (where.id === leader.id ? leader : null)),
      create: jest.fn(async ({ data }) => { const u = { id: `u${created.length + 1}`, createdAt: new Date(), ...data }; created.push(u); return u; }),
      update: jest.fn(async ({ where, data }) => { const u = created.find((x) => x.id === where.id); Object.assign(u, data); return u; }),
    },
    rollCallPresence: { create: jest.fn(async () => ({})) },
    $transaction: jest.fn(async (fn) => fn(prisma)),
  };
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/shared/utils/notifier', () => ({ notifyUser: jest.fn(async () => {}), notifyUsers: jest.fn(async () => {}) }));
jest.mock('../src/modules/congregations/checkin.service', () => ({
  callForTicket: jest.fn(async (id) => ({ id, title: 'Culto de jovens', date: new Date(), churchId: 'c1', congregationId: id === 'chamada-wtb' ? 'wtb' : null })),
}));
jest.mock('../src/modules/points/points.service', () => ({ award: jest.fn(async () => ({ points: 10, congregation: null })) }));

const { getPrismaClient } = require('../src/config/database');
const AuthService = require('../src/modules/auth/services/AuthService');

const db = getPrismaClient();
const created = db.created;
const auth = new AuthService({ findByEmail: jest.fn(async () => null) });

const dados = (extra = {}) => ({
  name: 'Jovem Teste', email: `j${Math.random()}@t.com`, password: 'Senha1234', confirmPassword: 'Senha1234',
  birthDate: '2008-05-10', gender: 'feminino', ...extra,
});

beforeEach(() => { created.length = 0; jest.clearAllMocks(); });

test('o convite mostra as igrejas da comunidade para escolher', async () => {
  const info = await auth.inviteInfo('convite123');
  expect(info.congregations.map((c) => c.name)).toEqual(['UMADBRÁS Sede', 'UMADBRÁS Waterbury']);
});

test('pelo convite: a igreja escolhida fica na conta', async () => {
  const res = await auth.registerByInvite('convite123', dados({ congregationId: 'wtb' }));
  expect(created).toHaveLength(1);
  expect(created[0].congregationId).toBe('wtb');
  expect(res.user.congregationId).toBe('wtb');
});

test('pelo convite: sem escolher a igreja (ou com uma igreja de fora) não cria a conta', async () => {
  await expect(auth.registerByInvite('convite123', dados())).rejects.toThrow('Escolha de qual igreja você é');
  await expect(auth.registerByInvite('convite123', dados({ congregationId: 'outra-comunidade' }))).rejects.toThrow('Escolha de qual igreja você é');
  expect(created).toHaveLength(0);
});

test('comunidade sem igrejas cadastradas: a pergunta não é obrigatória', async () => {
  db.congregation.findMany.mockResolvedValueOnce([]);
  await expect(auth.registerByInvite('convite123', dados())).resolves.toHaveProperty('token');
  expect(created[0].congregationId).toBeUndefined();
});

test('QR da chamada de uma igreja: fica nessa igreja, sem perguntar', async () => {
  await auth.registerByCheckIn('chamada-wtb', dados({ ticket: 't' }));
  expect(created[0].congregationId).toBe('wtb');
  expect(await auth.checkInSignupInfo('chamada-wtb', { ticket: 't' })).toEqual({ congregations: [] });
});

test('QR da chamada geral: pergunta a igreja e grava a escolhida', async () => {
  expect((await auth.checkInSignupInfo('chamada-geral', { ticket: 't' })).congregations).toHaveLength(2);
  await expect(auth.registerByCheckIn('chamada-geral', dados({ ticket: 't' }))).rejects.toThrow('Escolha de qual igreja você é');
  expect(created).toHaveLength(0);
  await auth.registerByCheckIn('chamada-geral', dados({ ticket: 't', congregationId: 'sede' }));
  expect(created[0].congregationId).toBe('sede');
});
