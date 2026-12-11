// Caixa ao lado do Doar: só aparece se a tesouraria ligar; mostra o saldo (entradas menos saídas) e a meta
jest.mock('../src/config/database', () => {
  const db = { church: { id: 'c1', leaderID: 'lider', donationConfig: null }, entries: [] };
  const prisma = {
    db,
    church: {
      findUnique: async () => ({ ...db.church }),
      update: async ({ data }) => Object.assign(db.church, data),
    },
    financeEntry: {
      groupBy: async () => ['entrada', 'saida'].map((kind) => ({
        kind, _sum: { amountCents: db.entries.filter((e) => e.kind === kind).reduce((n, e) => n + e.amountCents, 0) },
      })),
    },
  };
  return { getPrismaClient: () => prisma };
});

const { getPrismaClient } = require('../src/config/database');
const service = require('../src/modules/panels/panel.service');

const db = getPrismaClient().db;
const tesoureira = { id: 'tes', churchId: 'c1', cargo: 'tesoureiro', role: 'member' };
const jovem = { id: 'ana', churchId: 'c1', cargo: null, role: 'member' };
const base = { currency: 'USD', methods: [] };

beforeEach(() => { db.church.donationConfig = null; db.entries = []; });

test('desligado: os jovens não veem o caixa', async () => {
  await service.saveDonations(tesoureira, { ...base, showBalance: false, balanceGoal: '4000' });
  db.entries = [{ kind: 'entrada', amountCents: 50000 }];
  const seen = await service.getDonations(jovem);
  expect(seen.balance).toBeUndefined();
});

test('ligado: em caixa US$ 0 e meta US$ 4.000; depois entradas menos saídas', async () => {
  const saved = await service.saveDonations(tesoureira, { ...base, showBalance: true, balanceGoal: '4000' });
  expect(saved).toMatchObject({ showBalance: true, balanceGoalCents: 400000 });
  expect((await service.getDonations(jovem)).balance).toEqual({ cents: 0, goalCents: 400000 });
  db.entries = [{ kind: 'entrada', amountCents: 120000 }, { kind: 'entrada', amountCents: 5000 }, { kind: 'saida', amountCents: 25000 }];
  expect((await service.getDonations(jovem)).balance).toEqual({ cents: 100000, goalCents: 400000 });
});

test('sem meta, mostra só o caixa; meta inválida é recusada; jovem não muda a configuração', async () => {
  await service.saveDonations(tesoureira, { ...base, showBalance: true, balanceGoal: '' });
  expect((await service.getDonations(jovem)).balance).toEqual({ cents: 0, goalCents: null });
  await expect(service.saveDonations(tesoureira, { ...base, showBalance: true, balanceGoal: '-5' })).rejects.toThrow('Meta do caixa inválida');
  await expect(service.saveDonations(jovem, { ...base, showBalance: true })).rejects.toThrow();
});
