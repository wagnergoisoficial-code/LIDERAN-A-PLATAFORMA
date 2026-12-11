// Palavra profética: vai pelo PV (as regras do PV valem), com versículo verdadeiro, aviso e 1 ponto
jest.mock('../src/config/database', () => ({ getPrismaClient: () => ({}) }));
jest.mock('../src/shared/utils/notifier', () => ({ notifyUser: jest.fn(async () => {}) }));
jest.mock('../src/modules/points/points.service', () => ({ award: jest.fn(async () => ({ points: 1 })) }));

const { notifyUser } = require('../src/shared/utils/notifier');
const points = require('../src/modules/points/points.service');
const service = require('../src/modules/conversations/conversation.service');

const ana = { id: 'ana', name: 'Ana Souza', churchId: 'c1' };

beforeEach(() => {
  jest.restoreAllMocks();
  jest.spyOn(service, 'start').mockResolvedValue({ id: 'conv1' });
  jest.spyOn(service, 'send').mockImplementation(async (user, conversationId, text, extra) => ({ id: 'm1', content: text, ...extra }));
  notifyUser.mockClear();
  points.award.mockClear();
});

test('manda no PV com o versículo tirado da Bíblia (não do que o site mandou), avisa e dá 1 ponto', async () => {
  const r = await service.sendProphetic(ana, 'bia', { content: 'Deus está contigo nesta semana.', verse: { book: 'ISA', chapter: 41, verse: 10 } });
  expect(service.start).toHaveBeenCalledWith(ana, 'bia');
  const extra = service.send.mock.calls[0][3];
  expect(extra).toMatchObject({ kind: 'profetica', verseRef: 'Isaías 41:10' });
  expect(extra.verseText.length).toBeGreaterThan(20);
  expect(notifyUser).toHaveBeenCalledWith('bia', expect.objectContaining({ title: '✨ Ana Souza enviou uma palavra profética para você', linkType: 'conversation', linkId: 'conv1' }));
  expect(points.award).toHaveBeenCalledWith({ userId: 'ana', action: 'palavra', refId: 'm1' });
  expect(r.conversationId).toBe('conv1');
});

test('sem versículo também vai; palavra vazia ou versículo inexistente são recusados', async () => {
  await expect(service.sendProphetic(ana, 'bia', { content: 'Você é amado.' })).resolves.toBeTruthy();
  expect(service.send.mock.calls[0][3]).toMatchObject({ kind: 'profetica', verseRef: null, verseText: null });
  await expect(service.sendProphetic(ana, 'bia', { content: ' ' })).rejects.toThrow('Escreva a palavra');
  await expect(service.sendProphetic(ana, 'bia', { content: 'Palavra', verse: { book: 'ISA', chapter: 41, verse: 99 } })).rejects.toThrow('Versículo não encontrado');
});

test('quem não pode conversar (outra comunidade, bloqueio) não recebe: o erro do PV vale aqui', async () => {
  service.start.mockRejectedValueOnce(Object.assign(new Error('Não é possível conversar com este membro'), { statusCode: 403 }));
  await expect(service.sendProphetic(ana, 'bloqueado', { content: 'Uma palavra' })).rejects.toThrow('Não é possível conversar');
  expect(notifyUser).not.toHaveBeenCalled();
  expect(points.award).not.toHaveBeenCalled();
});
