// Vídeos: reações e comentários como nas publicações, cada comunidade vendo só os seus
jest.mock('../src/config/database', () => {
  const tables = { video: [], videoReaction: [], videoComment: [], user: [] };
  let seq = 0;
  const match = (row, where = {}) => Object.entries(where).every(([k, v]) => row[k] === v);
  const model = (name) => ({
    findUnique: jest.fn(async ({ where }) => { const r = tables[name].find((x) => match(x, where)); return r ? { ...r } : null; }),
    findMany: jest.fn(async ({ where, include } = {}) => tables[name].filter((x) => match(x, where)).map((v) => {
      const out = { ...v, user: null, church: { id: v.churchId, name: v.churchId, leaderID: null } };
      if (include?.reactions) out.reactions = tables.videoReaction.filter((r) => r.videoId === v.id && match(r, include.reactions.where));
      if (include?.comments) {
        out.comments = tables.videoComment.filter((c) => c.videoId === v.id && match(c, include.comments.where))
          .map((c) => ({ ...c, user: tables.user.find((u) => u.id === c.userId) }));
      }
      return out;
    })),
    count: jest.fn(async ({ where }) => tables[name].filter((x) => match(x, where)).length),
    create: jest.fn(async ({ data }) => {
      if (name === 'videoReaction' && tables.videoReaction.some((r) => r.videoId === data.videoId && r.userId === data.userId && r.type === data.type)) {
        throw Object.assign(new Error('dup'), { code: 'P2002' });
      }
      const row = { id: `${name}${++seq}`, createdAt: new Date(), ...data };
      tables[name].push(row);
      return { ...row, user: tables.user.find((u) => u.id === row.userId) };
    }),
    deleteMany: jest.fn(async ({ where }) => { const before = tables[name].length; tables[name] = tables[name].filter((x) => !match(x, where)); return { count: before - tables[name].length }; }),
    delete: jest.fn(async ({ where }) => { tables[name] = tables[name].filter((x) => !match(x, where)); return {}; }),
  });
  const prisma = { get tables() { return tables; } };
  Object.keys(tables).forEach((n) => { prisma[n] = model(n); });
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/shared/utils/notifier', () => ({ notifyUser: jest.fn(async () => {}), notifyUsers: jest.fn(async () => {}), notifyChurch: jest.fn(async () => {}), preview: (t) => t }));
jest.mock('../src/modules/points/points.service', () => ({ award: jest.fn(async () => ({ points: 1 })), revoke: jest.fn(async () => {}) }));

const { getPrismaClient } = require('../src/config/database');
const { notifyUser } = require('../src/shared/utils/notifier');
const points = require('../src/modules/points/points.service');
const videos = require('../src/modules/videos/video.service');

const db = getPrismaClient();
const u = (id, churchId, role = 'member') => ({ id, name: id, churchId, role, profileImage: null });
const ana = u('ana', 'c1'); const bia = u('bia', 'c1'); const caio = u('caio', 'c2'); const lider = u('lider', 'c1', 'leader');
beforeEach(() => {
  Object.keys(db.tables).forEach((k) => { db.tables[k].length = 0; });
  db.tables.user.push(ana, bia, caio, lider);
  db.tables.video.push({ id: 'v1', title: 'Louvor de domingo', userId: 'ana', churchId: 'c1', status: 'approved', createdAt: new Date() },
    { id: 'v2', title: 'Esperando', userId: 'ana', churchId: 'c1', status: 'pending', createdAt: new Date() });
  notifyUser.mockClear(); points.award.mockClear(); points.revoke.mockClear();
});

test('curtir e reagir: conta na lista, avisa quem enviou só na primeira reação', async () => {
  await videos.react(bia, 'v1', 'amen');
  await videos.react(bia, 'v1', 'fire');
  await videos.react(bia, 'v1', 'fire');
  expect(notifyUser).toHaveBeenCalledTimes(1);
  expect(notifyUser).toHaveBeenCalledWith('ana', expect.objectContaining({ title: 'bia reagiu ao seu vídeo', linkType: 'video' }));
  const [v] = (await videos.list(bia)).videos;
  expect(v.reactions).toMatchObject({ amen: 1, fire: 1, heart: 0 });
  expect(v.myReactions.sort()).toEqual(['amen', 'fire']);
  await videos.unreact(bia, 'v1', 'fire');
  expect((await videos.list(bia)).videos[0].reactions.fire).toBe(0);
  await expect(videos.react(bia, 'v1', 'like')).rejects.toThrow('Reação inválida');
  await expect(videos.react(bia, 'v2', 'amen')).rejects.toThrow('não encontrado');
});

test('comentar: aparece, dá o ponto de comentar e avisa quem enviou', async () => {
  const c = await videos.comment(bia, 'v1', '  Que louvor lindo!  ');
  expect(c).toMatchObject({ content: 'Que louvor lindo!', userName: 'bia' });
  expect(points.award).toHaveBeenCalledWith({ userId: 'bia', action: 'comentario', refId: c.id });
  expect(notifyUser).toHaveBeenCalledWith('ana', expect.objectContaining({ title: 'bia comentou seu vídeo' }));
  expect((await videos.list(ana)).videos[0].comments.map((x) => x.content)).toEqual(['Que louvor lindo!']);
  await expect(videos.comment(bia, 'v1', '   ')).rejects.toThrow('Escreva um comentário');
  await expect(videos.comment(bia, 'v1', 'x'.repeat(1001))).rejects.toThrow('no máximo 1000');
});

test('outra comunidade vê o vídeo, mas não vê as reações nem os comentários daqui (e não avisa ninguém)', async () => {
  await videos.react(bia, 'v1', 'heart');
  await videos.comment(bia, 'v1', 'Glória!');
  notifyUser.mockClear();
  const deles = (await videos.list(caio)).videos[0];
  expect(deles.reactions.heart).toBe(0);
  expect(deles.comments).toEqual([]);
  await videos.comment(caio, 'v1', 'Amém de Chicopee');
  await videos.react(caio, 'v1', 'amen');
  expect(notifyUser).not.toHaveBeenCalled();
  expect((await videos.list(ana)).videos[0].comments.map((x) => x.content)).toEqual(['Glória!']);
});

test('apagar comentário: quem comentou ou o líder; outro jovem não; o ponto sai', async () => {
  const c = await videos.comment(bia, 'v1', 'Oi');
  await expect(videos.deleteComment(ana, 'v1', c.id)).rejects.toThrow('só pode excluir os seus');
  await videos.deleteComment(lider, 'v1', c.id);
  expect(points.revoke).toHaveBeenCalledWith({ userId: 'bia', action: 'comentario', refId: c.id });
  expect((await videos.list(ana)).videos[0].comments).toEqual([]);
  const d = await videos.comment(bia, 'v1', 'De novo');
  await expect(videos.deleteComment(caio, 'v1', d.id)).rejects.toThrow('não encontrado');
});
