// Um amigo falou com a pessoa: o celular toca quando comentam ou oram por ela. Base de dados real (temporária);
// só o envio ao celular é simulado, para nenhum aviso sair de verdade.
jest.mock('web-push', () => ({
  generateVAPIDKeys: () => ({ publicKey: 'pub', privateKey: 'priv' }),
  sendNotification: jest.fn(async () => ({ statusCode: 201 })),
}));
const webpush = require('web-push');
const { getPrismaClient, disconnectPrisma } = require('../../src/config/database');
const friend = require('../../src/modules/push/friend.service');
const { inLang } = require('../../src/shared/i18n');
const PostService = require('../../src/modules/posts/services/PostService');
const PostRepository = require('../../src/modules/posts/repositories/PostRepository');
const CommentRepository = require('../../src/modules/posts/repositories/CommentRepository');
const PrayerService = require('../../src/modules/prayers/services/PrayerService');
const PrayerRepository = require('../../src/modules/prayers/repositories/PrayerRepository');
const stories = require('../../src/modules/stories/story.service');

const db = getPrismaClient();
// Março de 2027 em Connecticut antes do dia 14 (UTC-5): dia d, hora h
const at = (d, h, m = 0) => new Date(Date.UTC(2027, 2, d, h + 5, m));
const C = 'fal-igreja';
const uid = (id) => `fal-${id}`;
const NAMES = { ana: 'Ana Souza', bia: 'Bia Lima', caio: 'Caio Rocha', dani: 'Dani Reis' };

const person = (id, extra = {}) => db.user.create({ data: {
  id: uid(id), name: NAMES[id], email: `${id}@falou.test`, password: 'x', role: 'member', status: 'active', churchId: C, lastActiveAt: at(9, 12), ...extra,
} });
// O que o sininho já tem: quem falou, quando e o quê
const said = (by, when, extra = {}) => db.notification.create({ data: {
  userId: uid('ana'), friendId: uid(by), type: 'new_comment', title: 'x', body: 'Que foto linda!', linkId: 'post1', linkType: 'post', createdAt: when, ...extra,
} });
const sent = () => webpush.sendNotification.mock.calls.map(([, body]) => JSON.parse(body));
const clear = async () => {
  await db.appSetting.deleteMany({ where: { key: { startsWith: 'amigos-manha:' } } });
  await db.user.deleteMany({ where: { id: { startsWith: 'fal-' } } });
  await db.church.deleteMany({ where: { id: { startsWith: 'fal-' } } });
};

beforeEach(async () => {
  await clear();
  webpush.sendNotification.mockClear();
  await db.church.create({ data: { id: C, name: 'Igreja do teste' } });
  for (const id of Object.keys(NAMES)) await person(id);
  await db.pushSubscription.create({ data: { endpoint: 'https://push.test/ana', p256dh: 'k', auth: 'a', userId: uid('ana') } });
});
afterEach(() => jest.restoreAllMocks());
afterAll(async () => { await clear(); await disconnectPrisma(); });

test('comentário toca no celular: quem foi, o que escreveu, e o toque abre a publicação', async () => {
  await said('bia', at(10, 15));
  expect(await friend.arrived(uid('ana'), at(10, 15))).toEqual({ sent: 1 });
  expect(sent()).toEqual([{ title: 'Bia comentou sua publicação', body: 'Que foto linda!', url: '/post/post1', tag: 'amigos' }]);
});

test('no máximo um toque por hora: dentro da hora o mesmo aviso só muda de texto', async () => {
  await said('bia', at(10, 15)); await friend.arrived(uid('ana'), at(10, 15));
  await said('caio', at(10, 15, 20)); await friend.arrived(uid('ana'), at(10, 15, 20));
  await said('dani', at(10, 15, 40), { type: 'praying', linkType: 'prayer_request', linkId: 'p1' }); await friend.arrived(uid('ana'), at(10, 15, 40));
  await said('bia', at(10, 16, 5)); await friend.arrived(uid('ana'), at(10, 16, 5));
  expect(sent().map((p) => [p.title, p.body, !!p.quiet, p.tag])).toEqual([
    ['Bia comentou sua publicação', 'Que foto linda!', false, 'amigos'],
    ['Caio e Bia falaram com você', '2 comentários', true, 'amigos'],
    ['Dani e mais 2 falaram com você', '2 comentários e 1 oração por você', true, 'amigos'],
    ['Bia e mais 2 falaram com você', '3 comentários e 1 oração por você', false, 'amigos'],
  ]);
  // Coisas diferentes: abre o feed, com o sininho; a mesma publicação: abre a publicação
  expect(sent().map((p) => p.url)).toEqual(['/post/post1', '/post/post1', '/', '/']);
});

test('no iPhone, que não junta avisos, dentro da hora não vai mais nada', async () => {
  await db.pushSubscription.create({ data: { endpoint: 'https://web.push.apple.com/QGx', p256dh: 'k', auth: 'a', userId: uid('ana') } });
  const to = () => webpush.sendNotification.mock.calls.map(([sub]) => new URL(sub.endpoint).host).sort();
  await said('bia', at(10, 15)); await friend.arrived(uid('ana'), at(10, 15));
  expect(to()).toEqual(['push.test', 'web.push.apple.com']);
  webpush.sendNotification.mockClear();
  await said('caio', at(10, 15, 20)); await friend.arrived(uid('ana'), at(10, 15, 20));
  expect(to()).toEqual(['push.test']);
  webpush.sendNotification.mockClear();
  await said('dani', at(10, 16, 1)); await friend.arrived(uid('ana'), at(10, 16, 1));
  expect(to()).toEqual(['push.test', 'web.push.apple.com']);
});

test('das 21h às 8h nada toca; às 8h vai um aviso só, uma vez', async () => {
  for (const [by, when] of [['bia', at(10, 21)], ['caio', at(10, 23, 30)], ['bia', at(11, 7, 59)]]) {
    await said(by, when);
    expect(await friend.arrived(uid('ana'), when)).toEqual({ sent: 0, skipped: 'hora' });
  }
  expect(await friend.morningTick(at(11, 7, 55))).toEqual({ skipped: 'hora' });
  expect(await friend.morningTick(at(11, 8, 2))).toEqual({ sent: 1 });
  expect(await friend.morningTick(at(11, 8, 7))).toEqual({ skipped: 'feito' });
  expect(sent()).toEqual([{ title: 'Bia e Caio falaram com você', body: '3 comentários', url: '/post/post1', tag: 'amigos' }]);
});

test('o aviso das 8h não vai para quem entrou depois do comentário, nem repete o que tocou de dia', async () => {
  await said('bia', at(10, 20)); // de dia: já tocou na hora
  expect(await friend.morningTick(at(11, 8, 2))).toEqual({ sent: 0 });
  await said('caio', at(11, 22));
  await db.user.update({ where: { id: uid('ana') }, data: { lastActiveAt: at(11, 23) } });
  expect(await friend.morningTick(at(12, 8, 2))).toEqual({ sent: 0 });
  // Servidor parado às 8h: ainda sai até as 11h, e depois já não
  await said('dani', at(12, 22));
  expect(await friend.morningTick(at(13, 11, 1))).toEqual({ skipped: 'hora' });
  expect(await friend.morningTick(at(13, 10, 50))).toEqual({ sent: 1 });
});

test('o aviso das 8h conta como toque: até as 9h o seguinte não toca; se ela já tinha visto de noite, toca', async () => {
  await said('bia', at(10, 22, 15));
  expect(await friend.morningTick(at(11, 8, 2))).toEqual({ sent: 1 });
  await said('caio', at(11, 8, 20)); await friend.arrived(uid('ana'), at(11, 8, 20));
  await said('dani', at(11, 9, 3)); await friend.arrived(uid('ana'), at(11, 9, 3));
  expect(sent().map((p) => [p.title, !!p.quiet])).toEqual([
    ['Bia comentou sua publicação', false], ['Caio e Bia falaram com você', true], ['Dani e mais 2 falaram com você', false],
  ]);
  // De madrugada também conta; quem viu antes das 8h não recebeu o aviso da manhã, e o primeiro comentário do dia toca
  await said('bia', at(12, 1, 40));
  await db.user.update({ where: { id: uid('ana') }, data: { lastActiveAt: at(12, 7) } });
  webpush.sendNotification.mockClear();
  expect(await friend.morningTick(at(12, 8, 2))).toEqual({ sent: 0 });
  await said('caio', at(12, 8, 20)); await friend.arrived(uid('ana'), at(12, 8, 20));
  expect(sent().map((p) => [p.title, !!p.quiet])).toEqual([['Caio comentou sua publicação', false]]);
});

test('o que a pessoa já viu não volta a ser contado', async () => {
  await said('bia', at(10, 10)); await said('caio', at(10, 11));
  await db.user.update({ where: { id: uid('ana') }, data: { lastActiveAt: at(10, 12) } });
  await said('dani', at(10, 15));
  await friend.arrived(uid('ana'), at(10, 15));
  expect(sent().map((p) => p.title)).toEqual(['Dani comentou sua publicação']);
});

test('de quem a pessoa bloqueou, nada chega ao celular', async () => {
  await db.blockedUser.create({ data: { blockerId: uid('ana'), blockedId: uid('bia') } });
  await said('bia', at(10, 15));
  expect(await friend.arrived(uid('ana'), at(10, 15))).toEqual({ sent: 0 });
  await said('caio', at(10, 15, 5)); await friend.arrived(uid('ana'), at(10, 15, 5));
  expect(sent().map((p) => [p.title, !!p.quiet])).toEqual([['Caio comentou sua publicação', false]]);
  await said('bia', at(10, 22));
  expect(await friend.morningTick(at(11, 8, 2))).toEqual({ sent: 0 });
});

test('o texto do pedido de oração não aparece na tela bloqueada', async () => {
  await said('bia', at(10, 15), { type: 'praying', body: 'Meus pais estão se separando', linkType: 'prayer_request', linkId: 'p1' });
  await friend.arrived(uid('ana'), at(10, 15));
  expect(sent()).toEqual([{ title: 'Bia está orando por você', body: 'Você não está só. Toque para ver.', url: '/', tag: 'amigos' }]);
});

test('título com até 40 letras e texto com até 90, nos dois idiomas', () => {
  const names = { a: 'Maximiliano', b: 'Guilherme', c: 'Ana' };
  const n = (friendId, extra = {}) => ({ friendId, type: 'new_comment', linkType: 'post', body: 'x'.repeat(200), ...extra });
  const praying = (friendId) => n(friendId, { type: 'praying' });
  const many = Array.from({ length: 12 }, (_, i) => n('c', { friendId: ['b', 'c', 'a'][i % 3] }));
  for (const lang of ['pt', 'en']) {
    inLang(lang, () => {
      for (const news of [[n('a')], [n('a', { linkType: 'video' })], [n('a', { type: 'story' })], [praying('a')], [n('a'), n('a')], [n('b'), n('a')], [...many, praying('a')]]) {
        const { title, body } = friend.messageOf(news, names);
        expect([lang, title, title.length <= 40]).toEqual([lang, title, true]);
        expect(body.length).toBeLessThanOrEqual(90);
      }
    });
  }
});

test('comentar, orar e responder ao story chamam o celular do dono; curtir fica só no sininho', async () => {
  const called = jest.spyOn(friend, 'arrived').mockResolvedValue({ sent: 0 });
  const posts = new PostService(new PostRepository(), new CommentRepository());
  const prayers = new PrayerService(new PrayerRepository());
  const bia = await db.user.findUnique({ where: { id: uid('bia') } });
  const post = await db.post.create({ data: { content: 'Meu dia', userId: uid('ana'), churchId: C } });
  const request = await db.prayerRequest.create({ data: { title: 'Prova', content: 'Ore por mim', userId: uid('ana'), churchId: C } });
  const story = await db.story.create({ data: { text: 'Oi', bg: 'azul', expiresAt: new Date(Date.now() + 3600000), authorId: uid('ana'), churchId: C } });
  const bell = () => db.notification.findMany({ where: { userId: uid('ana') }, select: { type: true, friendId: true }, orderBy: { createdAt: 'asc' } });

  await posts.reactToPost(post.id, bia, 'amen');
  expect(called).not.toHaveBeenCalled();
  expect(await bell()).toEqual([{ type: 'reaction', friendId: null }]);

  await posts.addComment({ postId: post.id, content: 'Que lindo!' }, bia);
  await prayers.pray(request.id, bia);
  await stories.comment(bia, story.id, 'Amei');
  expect(called.mock.calls.map(([id]) => id)).toEqual([uid('ana'), uid('ana'), uid('ana')]);
  expect((await bell()).slice(1)).toEqual([
    { type: 'new_comment', friendId: uid('bia') }, { type: 'praying', friendId: uid('bia') }, { type: 'story', friendId: uid('bia') },
  ]);

  // Comentar a própria publicação não avisa ninguém
  await posts.addComment({ postId: post.id, content: 'Obrigada!' }, await db.user.findUnique({ where: { id: uid('ana') } }));
  expect(called).toHaveBeenCalledTimes(3);
});
