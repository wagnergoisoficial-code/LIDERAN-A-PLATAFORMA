// Jovens de 13 a 17 anos criam a conta sozinhos pelo convite (e pelo QR do culto) e entram direto.
// Menores de 13 continuam sendo cadastrados pela liderança, com o responsável.
jest.mock('../src/config/database', () => {
  const created = [];
  const church = { id: 'c1', name: 'UMADBRÁS-CT', inviteCode: 'convite123', leaderID: 'lider' };
  const leader = { id: 'lider', role: 'leader', churchId: 'c1', leaderVerifiedAt: new Date() };
  const prisma = {
    created,
    church: { findUnique: jest.fn(async ({ where }) => ((where.inviteCode === church.inviteCode || where.id === church.id) ? church : null)) },
    congregation: { findMany: jest.fn(async () => []) }, // comunidade sem igrejas: a pergunta da igreja não aparece
    user: {
      findUnique: jest.fn(async ({ where }) => (where.id === leader.id ? leader : null)),
      create: jest.fn(async ({ data }) => { const u = { id: `u${created.length + 1}`, createdAt: new Date(), ...data }; created.push(u); return u; }),
    },
    $transaction: jest.fn(async (fn) => fn(prisma)),
  };
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/shared/utils/notifier', () => ({ notifyUser: jest.fn(async () => {}), notifyUsers: jest.fn(async () => {}) }));
jest.mock('../src/modules/guardians/guardian.service', () => ({
  resolveGuardian: jest.fn(async () => ({ account: { id: 'mae', name: 'Mãe', email: 'mae@t.com' }, relationship: 'mae', created: true })),
  link: jest.fn(async () => {}),
}));

const { getPrismaClient } = require('../src/config/database');
const AuthService = require('../src/modules/auth/services/AuthService');
const RegisterMemberDto = require('../src/modules/auth/dtos/RegisterMemberDto');
const guardians = require('../src/modules/guardians/guardian.service');

const created = getPrismaClient().created;
const auth = new AuthService({ findByEmail: jest.fn(async () => null) });

// Data de nascimento de quem faz `anos` anos hoje (menos um dia, para não cair no aniversário)
const nascido = (anos) => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - anos);
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
};
const dados = (anos, extra = {}) => ({
  name: 'Rayssa Teste', email: `j${anos}${Math.random()}@t.com`, password: 'Senha1234', confirmPassword: 'Senha1234',
  birthDate: nascido(anos), gender: 'feminino', ...extra,
});

beforeEach(() => { created.length = 0; jest.clearAllMocks(); });

test('16 anos pelo convite: cria a conta, entra direto e já recebe o token', async () => {
  const res = await auth.registerByInvite('convite123', dados(16));
  expect(created).toHaveLength(1);
  expect(created[0]).toMatchObject({ churchId: 'c1', role: 'member', status: 'active' });
  expect(guardians.resolveGuardian).not.toHaveBeenCalled();
  expect(res.token).toBeTruthy();
});

test('13 anos pelo convite também entra; 12 anos não', async () => {
  await expect(auth.registerByInvite('convite123', dados(13))).resolves.toHaveProperty('token');
  await expect(auth.registerByInvite('convite123', dados(12))).rejects.toThrow('Menores de 13 anos');
  expect(created).toHaveLength(1);
});

test('um responsável mandado pelo convite é ignorado: o cadastro é do próprio jovem', async () => {
  await auth.registerByInvite('convite123', dados(15, { guardian: { name: 'X', email: 'x@t.com', password: 'Senha1234', relationship: 'mae' } }));
  expect(guardians.resolveGuardian).not.toHaveBeenCalled();
  expect(created[0].status).toBe('active');
});

test('as regras de sempre continuam: senhas diferentes não passam', async () => {
  await expect(auth.registerByInvite('convite123', dados(16, { confirmPassword: 'Outra1234' }))).rejects.toThrow('senhas');
  expect(created).toHaveLength(0);
});

test('quando a liderança cadastra um menor, o responsável continua obrigatório e a conta espera os pais', async () => {
  const leader = { id: 'lider', role: 'leader', churchId: 'c1' };
  const semResponsavel = new RegisterMemberDto({ ...dados(16), churchId: 'c1' });
  expect(() => semResponsavel.validate()).toThrow('responsável');

  const comResponsavel = new RegisterMemberDto({ ...dados(16), churchId: 'c1', guardian: { name: 'Mãe', email: 'mae@t.com', password: 'Senha1234', relationship: 'mae' } });
  comResponsavel.validate();
  const res = await auth.registerMember(comResponsavel, { ...leader, leaderID: 'lider' });
  expect(res.pendingAuthorization).toBe(true);
  expect(created[0].status).toBe('pending_authorization');
  expect(guardians.link).toHaveBeenCalled();
});
