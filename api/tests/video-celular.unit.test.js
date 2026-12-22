// Vídeo direto do celular: link assinado para o Spaces, conferência do arquivo, publicação, recusa e apagar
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
const mockFiles = new Map();
jest.mock('../src/shared/utils/spaces.util', () => ({
  configured: jest.fn(() => true),
  uploadUrl: jest.fn(async (key, type) => `https://fourux-videos.nyc3.digitaloceanspaces.com/${key}?assinado=1&tipo=${encodeURIComponent(type)}`),
  head: jest.fn(async (key) => mockFiles.get(key) || null),
  remove: jest.fn(async (key) => { mockFiles.delete(key); }),
  makePublic: jest.fn(async (key) => { const f = mockFiles.get(key); if (f) f.public = true; }),
  publicUrl: (key) => `https://fourux-videos.nyc3.digitaloceanspaces.com/${key}`,
}));
jest.mock('../src/modules/points/points.service', () => ({ award: jest.fn(async () => ({})), revoke: jest.fn(async () => {}) }));

const { getPrismaClient } = require('../src/config/database');
const { notifyChurch, notifyUsers, notifyUser } = require('../src/shared/utils/notifier');
const videos = require('../src/modules/videos/video.service');
const spaces = require('../src/shared/utils/spaces.util');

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
  mockFiles.clear(); spaces.configured.mockReturnValue(true);
});


const MB = 1024 * 1024;
// O celular "envia" o arquivo: aparece no Spaces com o tamanho dado
const enviar = (slot, mb = 30) => {
  mockFiles.set(slot.video.key, { size: mb * MB, type: slot.video.contentType });
  if (slot.thumbnail) mockFiles.set(slot.thumbnail.key, { size: 80 * 1024, type: 'image/jpeg' });
};

test('o líder pede o link, envia o vídeo do celular e ele sai publicado com capa, em pé', async () => {
  expect((await videos.rights(pastor)).upload).toBe(true);
  const slot = await videos.uploadSlot(pastor, { contentType: 'video/quicktime', size: 30 * MB, thumbnail: true });
  expect(slot.video.key).toMatch(/^v\/c1\/pastor\/\d+-[0-9a-f]{12}\.mov$/);
  expect(slot.thumbnail.key).toBe(slot.video.key.replace(/\.mov$/, '.jpg'));
  expect(slot.video.url).toContain('assinado=1');
  enviar(slot);
  const v = await videos.create(pastor, { title: 'Louvor de domingo', category: 'louvor', upload: { key: slot.video.key, thumbnailKey: slot.thumbnail.key, portrait: true } });
  expect(v).toMatchObject({ status: 'approved', provider: 'upload', format: 'short' });
  expect(v.fileUrl).toBe(`https://fourux-videos.nyc3.digitaloceanspaces.com/${slot.video.key}`);
  expect(v.thumbnailUrl).toMatch(/\.jpg$/);
  expect(db.tables.video[0]).toMatchObject({ fileSize: 30 * MB, thumbnailKey: slot.thumbnail.key });
  // O vídeo e a capa ficam abertos para tocar
  expect(mockFiles.get(slot.video.key).public).toBe(true);
  expect(mockFiles.get(slot.thumbnail.key).public).toBe(true);
  expect(notifyChurch).toHaveBeenCalled();
});

test('jovem sem liberação envia do celular e espera a aprovação, como no link', async () => {
  const slot = await videos.uploadSlot(ana, { contentType: 'video/mp4', size: 10 * MB });
  enviar(slot, 10);
  const v = await videos.create(ana, { title: 'Ensaio do louvor', category: 'culto', upload: { key: slot.video.key } });
  expect(v).toMatchObject({ status: 'pending', provider: 'upload', format: 'video', thumbnailUrl: null });
  expect(notifyUsers).toHaveBeenCalledWith(['pastor'], expect.objectContaining({ type: 'video_pending' }));
});

test('tipo errado, arquivo grande demais ou envio desligado: avisa antes de enviar', async () => {
  await expect(videos.uploadSlot(ana, { contentType: 'image/png', size: MB })).rejects.toThrow('não é um vídeo');
  await expect(videos.uploadSlot(ana, { contentType: 'video/mp4', size: 201 * MB })).rejects.toThrow('200 MB');
  await expect(videos.uploadSlot(ana, { contentType: 'video/mp4' })).rejects.toThrow('tamanho');
  spaces.configured.mockReturnValue(false);
  await expect(videos.uploadSlot(ana, { contentType: 'video/mp4', size: MB })).rejects.toThrow('ainda não foi ligado');
  expect((await videos.rights(ana)).upload).toBe(false);
});

test('não dá para publicar o arquivo de outra pessoa, nem um que não chegou ou passou do limite', async () => {
  const slot = await videos.uploadSlot(joao, { contentType: 'video/mp4', size: MB });
  enviar(slot, 1);
  await expect(videos.create(ana, { title: 'Pegando o do João', category: 'culto', upload: { key: slot.video.key } })).rejects.toThrow('inválido');
  await expect(videos.create(joao, { title: 'Caminho estranho', category: 'culto', upload: { key: `v/c1/joao/../ana/x.mp4` } })).rejects.toThrow('inválido');
  const missing = await videos.uploadSlot(joao, { contentType: 'video/mp4', size: MB });
  await expect(videos.create(joao, { title: 'Não terminou', category: 'culto', upload: { key: missing.video.key } })).rejects.toThrow('não terminou');
  const big = await videos.uploadSlot(joao, { contentType: 'video/mp4', size: MB });
  enviar(big, 250); // mentiu o tamanho no pedido
  await expect(videos.create(joao, { title: 'Grande demais', category: 'culto', upload: { key: big.video.key } })).rejects.toThrow('200 MB');
  expect(mockFiles.has(big.video.key)).toBe(false);
  expect(db.tables.video).toHaveLength(0);
});

test('vídeo recusado ou apagado: o arquivo e a capa saem do Spaces', async () => {
  const a = await videos.uploadSlot(ana, { contentType: 'video/mp4', size: MB, thumbnail: true });
  enviar(a, 1);
  const pend = await videos.create(ana, { title: 'Recusar este', category: 'culto', upload: { key: a.video.key, thumbnailKey: a.thumbnail.key } });
  await videos.review(pastor, pend.id, { status: 'rejected', reason: 'Áudio ruim' });
  expect(mockFiles.has(a.video.key) || mockFiles.has(a.thumbnail.key)).toBe(false);

  const b = await videos.uploadSlot(pastor, { contentType: 'video/mp4', size: MB, thumbnail: true });
  enviar(b, 1);
  const pub = await videos.create(pastor, { title: 'Apagar este', category: 'culto', upload: { key: b.video.key, thumbnailKey: b.thumbnail.key } });
  await videos.remove(pastor, pub.id);
  expect(mockFiles.has(b.video.key) || mockFiles.has(b.thumbnail.key)).toBe(false);
});

test('o link do YouTube continua funcionando igual', async () => {
  const v = await videos.create(pastor, { url: 'https://youtu.be/dQw4w9WgXcQ', title: 'Culto ao vivo', category: 'culto' });
  expect(v).toMatchObject({ sourceId: 'dQw4w9WgXcQ' });
  expect(db.tables.video[0].provider).not.toBe('upload');
  expect(v.fileUrl).toBeUndefined();
});
