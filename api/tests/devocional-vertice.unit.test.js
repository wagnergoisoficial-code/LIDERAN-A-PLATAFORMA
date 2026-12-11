// Devocional: o Vértice também publica (com selo); jovem sem cargo não; quem escreveu tira do feed
jest.mock('../src/shared/utils/notifier', () => ({ notifyChurch: jest.fn(async () => {}), preview: (t) => t }));
const DevotionalService = require('../src/modules/devotionals/services/DevotionalService');

const store = [];
const repo = {
  create: async (data) => { const d = { id: `d${store.length + 1}`, likes: [], createdAt: new Date(), ...data }; store.push(d); return d; },
  findById: async (id) => store.find((d) => d.id === id) || null,
  update: async (id, data) => Object.assign(store.find((d) => d.id === id), data),
  delete: async () => {},
};
const service = new DevotionalService(repo);
const dto = { title: 'Força para hoje', content: 'Tudo posso naquele que me fortalece.', verse: 'Filipenses 4:13' };

test('Vértice publica com selo; líder sem selo; jovem sem cargo não publica', async () => {
  const v = await service.createDevotional(dto, { id: 'ana', churchId: 'c1', role: 'member', cargo: 'vertice' });
  expect(v.seal).toBe('vertice');
  const l = await service.createDevotional(dto, { id: 'w', churchId: 'c1', role: 'leader' });
  expect(l.seal).toBeNull();
  await expect(service.createDevotional(dto, { id: 'bia', churchId: 'c1', role: 'member', cargo: null })).rejects.toThrow('Vértice');
  await expect(service.createDevotional(dto, { id: 'caio', churchId: 'c1', role: 'member', cargo: 'tesoureiro' })).rejects.toThrow();
});

test('quem escreveu tira do feed; outro jovem não', async () => {
  const v = await service.createDevotional(dto, { id: 'ana', churchId: 'c1', role: 'member', cargo: 'vertice' });
  await expect(service.markAsInactive(v.id, { id: 'bia', churchId: 'c1', role: 'member' })).rejects.toThrow();
  await expect(service.markAsInactive(v.id, { id: 'ana', churchId: 'c1', role: 'member', cargo: 'vertice' })).resolves.toMatchObject({ isActive: false });
});
