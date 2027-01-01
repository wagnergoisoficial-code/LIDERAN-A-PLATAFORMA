// Denúncia com motivo: o que a pessoa escolheu chega ao líder, e um líder denunciado não lê a denúncia contra ele.
// Base de dados real (temporária); só o envio ao celular é simulado, para nenhum aviso sair de verdade.
jest.mock('web-push', () => ({
  generateVAPIDKeys: () => ({ publicKey: 'pub', privateKey: 'priv' }),
  sendNotification: jest.fn(async () => ({ statusCode: 201 })),
}));
const webpush = require('web-push');
const { getPrismaClient, disconnectPrisma } = require('../../src/config/database');
const reports = require('../../src/modules/reports/report.service');

const db = getPrismaClient();
const C = 'den-igreja';
const uid = (id) => `den-${id}`;
const P = {};

const person = async (id, name, extra = {}) => {
  P[id] = await db.user.create({ data: { id: uid(id), name, email: `${id}@denuncia.test`, password: 'x', role: 'member', status: 'active', churchId: C, ...extra } });
};
const bell = async (id) => (await db.notification.findMany({ where: { userId: uid(id), type: 'report' } })).map((n) => n.body);
const open = (id) => reports.list(P[id], { churchId: C, status: 'open' });
const clear = async () => {
  await db.user.deleteMany({ where: { id: { startsWith: 'den-' } } });
  await db.church.deleteMany({ where: { id: { startsWith: 'den-' } } });
};

beforeEach(async () => {
  await clear();
  webpush.sendNotification.mockClear();
  await db.church.create({ data: { id: C, name: 'Igreja do teste', leaderID: uid('lider') } });
  await person('lider', 'Líder Um', { role: 'leader' });
  await person('vice', 'Líder Dois', { role: 'leader', language: 'en' });
  await person('ana', 'Ana Souza');
  await person('caio', 'Caio Rocha');
  await db.pushSubscription.create({ data: { endpoint: 'https://push.test/lider', p256dh: 'k', auth: 'a', userId: uid('lider') } });
});
afterAll(async () => { await clear(); await disconnectPrisma(); });

describe('o motivo', () => {
  test('chega ao líder no painel e no sininho, no idioma de quem lê, e nunca na tela bloqueada', async () => {
    const { id } = await reports.create(P.ana, { targetType: 'profile', targetId: uid('caio'), reason: 'pedido', details: '  Foi ontem à noite  ' });
    expect(await open('lider')).toEqual([expect.objectContaining({ id, reason: 'pedido', details: 'Foi ontem à noite' })]);
    expect(await reports.get(P.lider, id)).toMatchObject({ reason: 'pedido', reporter: { name: 'Ana Souza' }, targetUser: { name: 'Caio Rocha' } });
    expect(await bell('lider')).toEqual(['Ana Souza denunciou um perfil: “Pediu foto, segredo ou encontro”']);
    expect(await bell('vice')).toEqual(['Ana Souza reported a profile: “Asked for a photo, a secret or to meet up”']);
    expect(webpush.sendNotification).not.toHaveBeenCalled();
    // O denunciado não fica sabendo
    expect(await db.notification.count({ where: { userId: uid('caio') } })).toBe(0);
  });

  test.each([[undefined], [''], ['inventado'], ['constructor'], [7], [{ a: 1 }]])('é opcional: com %p a denúncia vai na mesma, sem motivo', async (reason) => {
    await reports.create(P.ana, { targetType: 'profile', targetId: uid('caio'), reason });
    expect((await open('lider')).map((r) => r.reason)).toEqual(['quick']);
    expect(await bell('lider')).toEqual(['Ana Souza denunciou um perfil']);
  });

  test('dito depois, na mesma denúncia, junta-se a ela; denunciar outra vez sem motivo não o apaga', async () => {
    const again = (more) => reports.create(P.ana, { targetType: 'profile', targetId: uid('caio'), ...more });
    await again();
    expect((await again({ reason: 'ofensa' })).duplicate).toBe(true);
    await again();
    await again({ details: 'Foi no chat' });
    expect(await open('lider')).toEqual([expect.objectContaining({ reason: 'ofensa', details: 'Foi no chat' })]);
  });
});

describe('líder denunciado', () => {
  const against = () => reports.create(P.ana, { targetType: 'profile', targetId: uid('lider'), reason: 'pedido' });

  test('não vê, não abre, não conta nem arquiva a denúncia contra ele; o outro líder sim', async () => {
    const { id } = await against();
    expect(await open('lider')).toEqual([]);
    expect(await reports.countOpen(P.lider, C)).toBe(0);
    await expect(reports.get(P.lider, id)).rejects.toThrow('Denúncia não encontrada');
    await expect(reports.update(P.lider, id, { status: 'dismissed' })).rejects.toThrow('Denúncia não encontrada');
    expect(await bell('lider')).toEqual([]);

    expect((await open('vice')).map((r) => r.id)).toEqual([id]);
    expect(await reports.countOpen(P.vice, C)).toBe(1);
    expect((await reports.update(P.vice, id, { status: 'resolved' })).status).toBe('resolved');
  });

  test('continua a ver as outras, também a do chat inteiro, que não aponta para ninguém', async () => {
    await against();
    await reports.create(P.ana, { targetType: 'community_chat', targetId: C });
    await reports.create(P.ana, { targetType: 'profile', targetId: uid('caio') });
    expect((await open('lider')).map((r) => r.targetType).sort()).toEqual(['community_chat', 'profile']);
    expect(await reports.countOpen(P.lider, C)).toBe(2);
    expect(await reports.countOpen(P.vice, C)).toBe(3);
  });

  test('sem outro líder nem administrador, continua a vê-la: nenhuma denúncia fica sem dono', async () => {
    const others = { id: { not: uid('lider') }, status: 'active', OR: [{ role: 'admin' }, { id: uid('vice') }] };
    const ids = (await db.user.findMany({ where: others, select: { id: true } })).map((u) => u.id);
    await db.user.updateMany({ where: { id: { in: ids } }, data: { status: 'suspended' } });
    try {
      const { id } = await against();
      expect((await open('lider')).map((r) => r.id)).toEqual([id]);
      expect(await reports.countOpen(P.lider, C)).toBe(1);
      expect((await reports.get(P.lider, id)).id).toBe(id);
    } finally {
      await db.user.updateMany({ where: { id: { in: ids } }, data: { status: 'active' } });
    }
  });
});
