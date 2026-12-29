// Aviso de retorno: 3 a 6 dias sem entrar, um destaque do dia, no máximo um por semana. Base de dados real (temporária);
// só o envio ao celular é simulado, para nenhum aviso sair de verdade.
jest.mock('web-push', () => ({
  generateVAPIDKeys: () => ({ publicKey: 'pub', privateKey: 'priv' }),
  sendNotification: jest.fn(async () => ({ statusCode: 201 })),
}));
const webpush = require('web-push');
const { getPrismaClient, disconnectPrisma } = require('../../src/config/database');
const { runReturnPush } = require('../../src/modules/activity/return.service');

const db = getPrismaClient();
// Março de 2027 em Connecticut antes do dia 14 (UTC-5): dia d, hora h
const at = (d, h = 16, m = 5) => new Date(Date.UTC(2027, 2, d, h + 5, m));
const C = 'ret-igreja';
const uid = (id) => `ret-${id}`;

const person = async (id, daysAway, extra = {}, { phone = true, today = 10 } = {}) => {
  await db.user.create({ data: {
    id: uid(id), name: `${id[0].toUpperCase()}${id.slice(1)} Teste`, email: `${id}@retorno.test`, password: 'x', role: 'member', churchId: C,
    lastActiveAt: daysAway === null ? null : at(today - daysAway, 12), ...extra,
  } });
  if (phone) await db.pushSubscription.create({ data: { endpoint: `https://push.test/${id}`, p256dh: 'k', auth: 'a', userId: uid(id) } });
};
// Quem recebeu no celular, com o texto. O envio corre em segundo plano: espera chegarem os n avisos (e mais um instante, para apanhar algum a mais)
const phones = async (n) => {
  for (let i = 0; i < 100 && webpush.sendNotification.mock.calls.length < n; i++) await new Promise((r) => setTimeout(r, 20));
  await new Promise((r) => setTimeout(r, 100));
  return Object.fromEntries(webpush.sendNotification.mock.calls.map(([sub, body]) => [sub.endpoint.split('/').pop(), JSON.parse(body)]));
};
const prayer = (id, by, when) => db.prayerRequest.create({ data: { id: uid(id), title: 'Segredo da família', content: 'Texto íntimo do pedido', userId: uid(by), churchId: C, createdAt: when } });
const clear = async () => {
  await db.appSetting.deleteMany({ where: { key: { startsWith: 'return-push:' } } });
  await db.user.deleteMany({ where: { id: { startsWith: 'ret-' } } });
  await db.church.deleteMany({ where: { id: { startsWith: 'ret-' } } });
};

beforeEach(async () => {
  await clear();
  webpush.sendNotification.mockClear();
  await db.church.create({ data: { id: C, name: 'Igreja do teste' } });
  await person('lider', 0, { role: 'leader' }, { phone: false });
  await db.church.update({ where: { id: C }, data: { leaderID: uid('lider') } });
});
afterAll(async () => { await clear(); await disconnectPrisma(); });

test('só quem está há 3 a 6 dias sem entrar, com notificações ligadas', async () => {
  await person('hoje', 0); await person('dois', 2); await person('tres', 3); await person('seis', 6);
  await person('sete', 7); await person('vinte', 20); await person('nunca', null);
  await person('semcelular', 3, {}, { phone: false });
  await person('suspenso', 3, { status: 'suspended' }); await person('pai', 3, { role: 'guardian' });
  await prayer('p1', 'lider', at(10, 9));
  expect(await runReturnPush(at(10))).toEqual({ sent: 2 });
  expect(Object.keys(await phones(2)).sort()).toEqual(['seis', 'tres']);
  // O mesmo aviso fica no sininho de quem recebeu, e só deles
  expect(await db.notification.count({ where: { type: 'come_back', userId: { startsWith: 'ret-' } } })).toBe(2);
});

test('uma vez por dia e no máximo uma vez a cada 7 dias por pessoa', async () => {
  await person('tres', 3);
  await prayer('p1', 'lider', at(10, 9));
  expect(await runReturnPush(at(10))).toEqual({ sent: 1 });
  expect(await runReturnPush(at(10, 17))).toEqual({ skipped: 'feito' });
  await prayer('p2', 'lider', at(11, 9)); await prayer('p3', 'lider', at(12, 9));
  expect(await runReturnPush(at(11))).toEqual({ sent: 0 });
  expect(await runReturnPush(at(12))).toEqual({ sent: 0 });
  // Voltou no dia 12 e sumiu de novo: no dia 15 ainda não passou uma semana; no dia 17 (5 dias sem entrar), sim
  const back = new Date(Date.UTC(2027, 2, 12, 17));
  await db.user.update({ where: { id: uid('tres') }, data: { lastActiveAt: back } });
  const late = (d, h = 20) => new Date(Date.UTC(2027, 2, d, h, 10)); // depois do dia 14, horário de verão (UTC-4)
  await prayer('p4', 'lider', new Date(Date.UTC(2027, 2, 15, 12))); await prayer('p5', 'lider', new Date(Date.UTC(2027, 2, 17, 12)));
  expect(await runReturnPush(late(15))).toEqual({ sent: 0 });
  expect(await runReturnPush(late(17, 21))).toEqual({ sent: 1 }); // 7 dias completos, à hora
  await phones(2);
  expect(webpush.sendNotification).toHaveBeenCalledTimes(2);
});

test('duas instâncias ao mesmo tempo: a pessoa recebe um só', async () => {
  await person('tres', 3);
  await prayer('p1', 'lider', at(10, 9));
  const results = await Promise.all([runReturnPush(at(10)), runReturnPush(at(10))]);
  expect(results.filter((r) => r.sent === 1)).toHaveLength(1);
  await phones(1);
  expect(webpush.sendNotification).toHaveBeenCalledTimes(1);
});

test('sem destaque no dia não sai aviso, e a vez da semana não se gasta', async () => {
  await person('tres', 3);
  await prayer('velha', 'lider', at(8, 9)); // mais de 24 horas
  expect(await runReturnPush(at(10))).toEqual({ sent: 0 });
  expect((await db.user.findUnique({ where: { id: uid('tres') } })).returnPushAt).toBeNull();
  await prayer('nova', 'lider', at(11, 9)); // no dia seguinte (4 dias sem entrar) há uma: sai
  expect(await runReturnPush(at(11))).toEqual({ sent: 1 });
});

test('a ordem é aniversário, liderança, oração; ninguém recebe o próprio destaque nem o de quem bloqueou', async () => {
  await person('tres', 3); await person('aniver', 4, { birthDate: new Date('2008-03-10') }); await person('bloqueou', 5);
  await db.blockedUser.create({ data: { blockerId: uid('bloqueou'), blockedId: uid('aniver') } });
  await prayer('p1', 'lider', at(10, 9));
  await db.post.create({ data: { id: uid('casual'), content: 'Bom dia', userId: uid('lider'), churchId: C, createdAt: at(10, 11) } });
  await db.post.create({ data: { id: uid('aviso'), content: 'Culto dos jovens sábado às 19h', sector: 'lideranca', userId: uid('lider'), churchId: C, createdAt: at(10, 8) } });
  expect(await runReturnPush(at(10))).toEqual({ sent: 3 });
  const got = await phones(3);
  expect(got.tres).toMatchObject({ title: '🎂 Hoje é aniversário de Aniver!', url: '/' });
  expect(got.aniver).toMatchObject({ title: '📣 Novidade da liderança', body: 'Culto dos jovens sábado às 19h', url: `/post/${uid('aviso')}` });
  expect(got.bloqueou.title).toBe('📣 Novidade da liderança');
});

test('a oração não leva nome nem texto ao celular; cada um recebe no seu idioma', async () => {
  await person('tres', 3); await person('ingles', 3, { language: 'en' });
  await prayer('p1', 'lider', at(10, 9));
  await runReturnPush(at(10));
  const got = await phones(2);
  expect(got.tres.title).toBe('🙏 Alguém da comunidade pediu oração');
  expect(got.ingles.title).toBe('🙏 Someone in your community asked for prayer');
  expect(JSON.stringify(got)).not.toMatch(/Segredo|íntimo|Lider/);
});

test('só entre as 16h e as 20h', async () => {
  await person('tres', 3);
  await prayer('p1', 'lider', at(10, 1));
  expect(await runReturnPush(at(10, 15, 59))).toEqual({ skipped: 'hora' });
  expect(await runReturnPush(at(10, 20, 0))).toEqual({ skipped: 'hora' });
  expect(await runReturnPush(at(10, 19, 55))).toEqual({ sent: 1 });
});
