// Tesouraria: campanhas com termómetro e "Já doei" (sem base de dados real)
jest.mock('../src/shared/utils/notifier', () => ({ notifyUser: jest.fn(async () => {}), notifyUsers: jest.fn(async () => {}) }));
jest.mock('../src/config/database', () => {
  const db = { churches: [], users: [], campaigns: [], claims: [], entries: [] };
  let seq = 0;
  const id = (p) => `${p}${++seq}`;
  const match = (row, where = {}) => Object.entries(where).every(([k, v]) => {
    if (k === 'OR') return v.some((w) => match(row, w));
    if (v && typeof v === 'object' && 'in' in v) return v.in.includes(row[k]);
    return row[k] === v;
  });
  const pick = (row, select) => {
    if (!select) return { ...row };
    const out = {};
    for (const [k, v] of Object.entries(select)) {
      if (k === 'campaign') out.campaign = row.campaignId ? pick(db.campaigns.find((c) => c.id === row.campaignId), v.select) : null;
      else if (k === 'user') out.user = pick(db.users.find((u) => u.id === row.userId), v.select);
      else out[k] = row[k];
    }
    return out;
  };
  const prisma = {
    db,
    church: { findUnique: async ({ where }) => db.churches.find((c) => c.id === where.id) || null },
    user: { findMany: async ({ where, select }) => db.users.filter((u) => match(u, where)).map((u) => pick(u, select)) },
    campaign: {
      findMany: async ({ where, select }) => db.campaigns.filter((c) => match(c, where)).map((c) => pick(c, select)),
      findFirst: async ({ where, select }) => { const c = db.campaigns.find((x) => match(x, where)); return c ? pick(c, select) : null; },
      count: async ({ where }) => db.campaigns.filter((c) => match(c, where)).length,
      create: async ({ data, select }) => { const row = { id: id('camp'), closedAt: null, endsAt: null, description: null, createdAt: new Date(), ...data }; db.campaigns.push(row); return pick(row, select); },
      update: async ({ where, data, select }) => pick(Object.assign(db.campaigns.find((c) => c.id === where.id), data), select),
    },
    financeEntry: {
      groupBy: async ({ where }) => {
        const sums = {};
        db.entries.filter((e) => match(e, where)).forEach((e) => { sums[e.campaignId] = (sums[e.campaignId] || 0) + e.amountCents; });
        return Object.entries(sums).map(([campaignId, total]) => ({ campaignId, _sum: { amountCents: total } }));
      },
      create: async ({ data }) => { const row = { id: id('fin'), ...data }; db.entries.push(row); return row; },
    },
    donationClaim: {
      count: async ({ where }) => db.claims.filter((c) => match(c, where)).length,
      create: async ({ data, select }) => { const row = { id: id('claim'), status: 'pending', reason: null, createdAt: new Date(), reviewedAt: null, ...data }; db.claims.push(row); return pick(row, select); },
      findMany: async ({ where, select }) => db.claims.filter((c) => match(c, where)).map((c) => pick(c, select)),
      findFirst: async ({ where, select }) => { const c = db.claims.find((x) => match(x, where)); return c ? pick(c, select) : null; },
      updateMany: async ({ where, data }) => { const rows = db.claims.filter((c) => match(c, where)); rows.forEach((c) => Object.assign(c, data)); return { count: rows.length }; },
      update: async ({ where, data }) => Object.assign(db.claims.find((c) => c.id === where.id), data),
    },
  };
  prisma.$transaction = async (fn) => fn(prisma);
  return { getPrismaClient: () => prisma };
});

const { getPrismaClient } = require('../src/config/database');
const { notifyUser, notifyUsers } = require('../src/shared/utils/notifier');
const service = require('../src/modules/treasury/treasury.service');

const db = getPrismaClient().db;
const leader = { id: 'lider', name: 'Wagner', role: 'leader', churchId: 'c1' };
const treasurer = { id: 'tes', name: 'Tesoureira', role: 'member', cargo: 'tesoureiro', churchId: 'c1', status: 'active' };
const ana = { id: 'ana', name: 'Ana', role: 'member', churchId: 'c1', status: 'active' };
const bia = { id: 'bia', name: 'Bia', role: 'member', churchId: 'c1', status: 'active' };
const proof = { mimeType: 'image/webp', data: Buffer.from('print') };

beforeEach(() => {
  db.churches = [{ id: 'c1', name: 'UMADBRÁS', leaderID: 'lider', donationConfig: JSON.stringify({ currency: 'USD' }) }];
  db.users = [leader, treasurer, ana, bia];
  db.campaigns = [];
  db.claims = [];
  db.entries = [];
  notifyUser.mockClear();
  notifyUsers.mockClear();
});

describe('campanhas', () => {
  test('só a tesouraria e a liderança criam; a meta tem de ser válida', async () => {
    await expect(service.createCampaign(ana, { title: 'Congresso', goal: '3000' })).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.createCampaign(treasurer, { title: 'Congresso', goal: '0' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.createCampaign(treasurer, { title: '', goal: '10' })).rejects.toMatchObject({ statusCode: 400 });
    const c = await service.createCampaign(treasurer, { title: 'Congresso 2027', goal: '3000,50' });
    expect(c).toMatchObject({ title: 'Congresso 2027', goalCents: 300050, raisedCents: 0 });
  });

  test('o termómetro soma só as entradas da campanha; fechada sai da lista dos membros', async () => {
    const c = await service.createCampaign(leader, { title: 'Congresso 2027', goal: '3000' });
    db.entries.push(
      { campaignId: c.id, kind: 'entrada', amountCents: 50000 },
      { campaignId: c.id, kind: 'entrada', amountCents: 25000 },
      { campaignId: c.id, kind: 'saida', amountCents: 99999 },
      { campaignId: null, kind: 'entrada', amountCents: 10000 },
    );
    expect((await service.activeCampaigns(ana)).campaigns[0]).toMatchObject({ id: c.id, raisedCents: 75000 });
    await service.updateCampaign(treasurer, c.id, { closed: true });
    expect((await service.activeCampaigns(ana)).campaigns).toEqual([]);
    expect((await service.listCampaigns(treasurer)).campaigns[0].closedAt).toBeInstanceOf(Date);
  });
});

describe('"Já doei"', () => {
  test('o membro avisa com comprovante e a tesouraria e a liderança recebem o aviso', async () => {
    const c = await service.createCampaign(leader, { title: 'Congresso 2027', goal: '3000' });
    const claim = await service.createClaim(ana, { amount: '20', campaignId: c.id, note: 'Zelle' }, proof);
    expect(claim).toMatchObject({ amountCents: 2000, status: 'pending', hasProof: true, campaign: { id: c.id, title: 'Congresso 2027' } });
    const notified = notifyUsers.mock.calls[0][0];
    expect(notified.sort()).toEqual(['lider', 'tes']);
    expect(notifyUsers.mock.calls[0][1]).toMatchObject({ linkType: 'donations' });
  });

  test('valor inválido, campanha fechada ou demasiados avisos pendentes são recusados', async () => {
    await expect(service.createClaim(ana, { amount: '-5' })).rejects.toMatchObject({ statusCode: 400 });
    const c = await service.createCampaign(leader, { title: 'Velha', goal: '10' });
    await service.updateCampaign(leader, c.id, { closed: true });
    await expect(service.createClaim(ana, { amount: '5', campaignId: c.id })).rejects.toMatchObject({ statusCode: 400 });
    for (let i = 0; i < 10; i += 1) await service.createClaim(bia, { amount: '1' });
    await expect(service.createClaim(bia, { amount: '1' })).rejects.toMatchObject({ statusCode: 400 });
  });

  test('confirmar cria a entrada (com a campanha), sobe o termómetro e avisa o membro; não conta duas vezes', async () => {
    const c = await service.createCampaign(leader, { title: 'Congresso 2027', goal: '3000' });
    const claim = await service.createClaim(ana, { amount: '20', campaignId: c.id }, proof);
    await expect(service.confirmClaim(ana, claim.id)).rejects.toMatchObject({ statusCode: 403 });

    const done = await service.confirmClaim(treasurer, claim.id, { amount: '25' });
    expect(done).toMatchObject({ status: 'confirmed', amountCents: 2500 });
    expect(db.entries).toEqual([expect.objectContaining({ kind: 'entrada', category: 'Campanha', amountCents: 2500, memberId: 'ana', campaignId: c.id })]);
    expect(db.claims[0].financeEntryId).toBe(db.entries[0].id);
    expect((await service.activeCampaigns(ana)).campaigns[0].raisedCents).toBe(2500);
    expect(notifyUser).toHaveBeenCalledWith('ana', expect.objectContaining({ title: expect.stringContaining('foi confirmada') }));

    await expect(service.confirmClaim(treasurer, claim.id)).rejects.toMatchObject({ statusCode: 400 });
    expect(db.entries).toHaveLength(1);
  });

  test('não confirmar exige motivo e avisa o membro; não cria lançamento', async () => {
    const claim = await service.createClaim(ana, { amount: '20' });
    await expect(service.rejectClaim(treasurer, claim.id, { reason: '' })).rejects.toMatchObject({ statusCode: 400 });
    await service.rejectClaim(treasurer, claim.id, { reason: 'O valor não chegou à conta' });
    expect(db.claims[0]).toMatchObject({ status: 'rejected', reason: 'O valor não chegou à conta' });
    expect(db.entries).toEqual([]);
    expect(notifyUser).toHaveBeenCalledWith('ana', expect.objectContaining({ body: 'O valor não chegou à conta' }));
  });

  test('o comprovante só o vê o próprio membro e a tesouraria', async () => {
    const claim = await service.createClaim(ana, { amount: '20' }, proof);
    expect((await service.claimProof(ana, claim.id)).mimeType).toBe('image/webp');
    expect((await service.claimProof(treasurer, claim.id)).data.toString()).toBe('print');
    await expect(service.claimProof(bia, claim.id)).rejects.toMatchObject({ statusCode: 404 });
  });

  test('cada membro vê só os seus avisos; a tesouraria vê os pendentes de todos', async () => {
    await service.createClaim(ana, { amount: '20' });
    await service.createClaim(bia, { amount: '10' });
    expect((await service.myClaims(ana)).claims.map((c) => c.amountCents)).toEqual([2000]);
    const pending = await service.listClaims(treasurer);
    expect(pending.claims.map((c) => c.user.name).sort()).toEqual(['Ana', 'Bia']);
    expect(pending.currency).toBe('USD');
    await expect(service.listClaims(ana)).rejects.toMatchObject({ statusCode: 403 });
  });
});
