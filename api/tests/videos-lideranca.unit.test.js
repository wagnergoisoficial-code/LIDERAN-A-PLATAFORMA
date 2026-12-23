// Vídeos oficiais da liderança: quem posta direto, anúncio, aviso no celular, fixar e liberar pessoas
jest.mock('../src/config/database', () => {
  const tables = { video: [], user: [], church: [] };
  let seq = 0;
  const ok = (row, where = {}) => Object.entries(where).every(([k, v]) => {
    if (k === 'OR') return v.some((w) => ok(row, w));
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if ('in' in v) return v.in.includes(row[k]);
      if ('not' in v) return row[k] !== v.not;
    }
    return row[k] === v;
  });
  const withRel = (v) => ({ ...v, user: tables.user.find((u) => u.id === v.userId) || null, church: tables.church.find((c) => c.id === v.churchId) || null });
  const model = (name) => ({
    findUnique: jest.fn(async ({ where }) => { const r = tables[name].find((x) => ok(x, where)); return r ? (name === 'video' ? withRel(r) : { ...r }) : null; }),
    findFirst: jest.fn(async ({ where }) => { const r = tables[name].find((x) => ok(x, where)); return r ? { ...r } : null; }),
    findMany: jest.fn(async ({ where } = {}) => tables[name].filter((x) => ok(x, where)).map((r) => (name === 'video' ? withRel(r) : { ...r }))),
    create: jest.fn(async ({ data }) => { const row = { id: `${name}${++seq}`, createdAt: new Date(), pinnedAt: null, ...data }; tables[name].push(row); return withRel(row); }),
    update: jest.fn(async ({ where, data }) => { const r = tables[name].find((x) => ok(x, where)); Object.assign(r, data); return name === 'video' ? withRel(r) : { ...r }; }),
    delete: jest.fn(async ({ where }) => { tables[name] = tables[name].filter((x) => !ok(x, where)); return {}; }),
  });
  const prisma = { get tables() { return tables; } };
  Object.keys(tables).forEach((n) => { prisma[n] = model(n); });
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/shared/utils/notifier', () => ({
  notifyUser: jest.fn(async () => {}), notifyUsers: jest.fn(async () => {}), notifyChurch: jest.fn(async () => {}), preview: (t) => t,
}));
jest.mock('../src/modules/points/points.service', () => ({ award: jest.fn(async () => ({})), revoke: jest.fn(async () => {}) }));

const { getPrismaClient } = require('../src/config/database');
const { notifyChurch, notifyUsers, notifyUser } = require('../src/shared/utils/notifier');
const videos = require('../src/modules/videos/video.service');
const push = require('../src/modules/push/push.service');

const db = getPrismaClient();
const NORMAL = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const SHORT = 'https://youtube.com/shorts/aqz-KE-bpKQ?si=abc';
const u = (id, extra = {}) => ({ id, name: id, churchId: 'c1', role: 'member', status: 'active', age: 25, canPostVideo: false, profileImage: null, ...extra });
let pastor; let ana; let joao; let menor; let outro;

beforeEach(() => {
  Object.keys(db.tables).forEach((k) => { db.tables[k].length = 0; });
  pastor = u('pastor', { role: 'leader' }); ana = u('ana'); joao = u('joao'); menor = u('menor', { age: 15 }); outro = u('outro', { churchId: 'c2', role: 'leader' });
  db.tables.user.push(pastor, ana, joao, menor, outro);
  db.tables.church.push({ id: 'c1', name: 'UMADBRÁS-CT', leaderID: 'pastor' }, { id: 'c2', name: 'Outra', leaderID: 'outro' });
  [notifyChurch, notifyUsers, notifyUser].forEach((f) => f.mockClear());
});

test('o líder posta vídeo normal direto, e a mocidade recebe aviso no celular', async () => {
  const v = await videos.create(pastor, { url: NORMAL, title: 'Aviso do retiro', category: 'anuncio' });
  expect(v).toMatchObject({ status: 'approved', category: 'anuncio', format: 'video', pinnedAt: null });
  expect(notifyChurch).toHaveBeenCalledWith('c1', 'pastor', expect.objectContaining({
    title: 'Novo vídeo da liderança: Aviso do retiro', push: true, linkType: 'video', linkId: v.id,
  }));
  expect(push.urlFor('video', v.id)).toBe(`/videos?v=${v.id}`);
});

test('Shorts: reconhece o link e guarda como vídeo em pé', async () => {
  const v = await videos.create(pastor, { url: SHORT, title: 'Chamada pro culto', category: 'culto' });
  expect(v).toMatchObject({ sourceId: 'aqz-KE-bpKQ', format: 'short', status: 'approved' });
});

test('jovem posta vídeo direto (sem aprovação), mas não avisa a mocidade; a liderança fica sabendo', async () => {
  const v = await videos.create(ana, { url: NORMAL, title: 'Louvor de sábado', category: 'louvor' });
  expect(v.status).toBe('approved');
  expect(notifyChurch).not.toHaveBeenCalled();
  expect(notifyUsers).toHaveBeenCalledWith(['pastor'], expect.objectContaining({ type: 'video_new' }));
});

test('jovem sem permissão não posta anúncio nem fixa', async () => {
  await expect(videos.create(ana, { url: NORMAL, title: 'Meu anúncio', category: 'anuncio' })).rejects.toThrow('Só a liderança posta anúncio');
  const v = await videos.create(ana, { url: NORMAL, title: 'Louvor', category: 'louvor', pin: true });
  expect(v.pinnedAt).toBeNull();
  expect(await videos.rights(ana)).toMatchObject({ direct: true, announce: false, pin: false });
});

test('categoria antiga ou errada é recusada', async () => {
  await expect(videos.create(pastor, { url: NORMAL, title: 'Hino', category: 'hino' })).rejects.toThrow('Anúncio, Culto ou Louvor');
});

test('a liderança libera uma pessoa: ela posta direto e anúncio, mas não fixa', async () => {
  await videos.setPoster(pastor, 'ana', true);
  expect(notifyUser).toHaveBeenCalledWith('ana', expect.objectContaining({ type: 'video_poster' }));
  expect((await videos.posters(pastor)).map((p) => p.id)).toEqual(['ana']);
  expect(await videos.rights(ana)).toMatchObject({ direct: true, announce: true, pin: false });
  const v = await videos.create(ana, { url: NORMAL, title: 'Ensaio do louvor', category: 'anuncio', pin: true });
  expect(v).toMatchObject({ status: 'approved', pinnedAt: null });
  expect(notifyChurch).toHaveBeenCalledWith('c1', 'ana', expect.objectContaining({ push: true }));
  await expect(videos.pin(ana, v.id, true)).rejects.toThrow('Só os líderes');

  await videos.setPoster(pastor, 'ana', false);
  expect(await videos.rights(ana)).toMatchObject({ direct: true, announce: false });
});

test('só a liderança da comunidade libera; menor e líder não entram na lista', async () => {
  await expect(videos.setPoster(joao, 'ana', true)).rejects.toThrow('Só a liderança');
  await expect(videos.setPoster(outro, 'ana', true)).rejects.toThrow('Membro não encontrado');
  await expect(videos.setPoster(pastor, 'menor', true)).rejects.toThrow('adultos e ativos');
  await expect(videos.setPoster(pastor, 'pastor', true)).rejects.toThrow('já postam');
});

test('fixar e desfixar: só a liderança de quem postou; fixado ao postar', async () => {
  const v = await videos.create(pastor, { url: NORMAL, title: 'Importante', category: 'anuncio', pin: true });
  expect(v.pinnedAt).toBeInstanceOf(Date);
  const off = await videos.pin(pastor, v.id, false);
  expect(off.pinnedAt).toBeNull();
  const on = await videos.pin(pastor, v.id, true);
  expect(on.pinnedAt).toBeInstanceOf(Date);
  await expect(videos.pin(outro, v.id, false)).rejects.toThrow('Só os líderes');
  await expect(videos.pin(joao, v.id, false)).rejects.toThrow('Só os líderes');
});

test('a liderança apaga o vídeo a qualquer hora; jovem não apaga o dos outros', async () => {
  const v = await videos.create(pastor, { url: NORMAL, title: 'Para apagar', category: 'culto' });
  await expect(videos.remove(joao, v.id)).rejects.toThrow();
  await videos.remove(pastor, v.id);
  expect(db.tables.video).toHaveLength(0);
});

test('a lista diz o que cada um pode fazer', async () => {
  expect((await videos.list(pastor)).can).toMatchObject({ direct: true, pin: true });
  expect((await videos.list(joao)).can).toMatchObject({ direct: true, announce: false, pin: false });
});
