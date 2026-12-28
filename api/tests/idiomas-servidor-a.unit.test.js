// O servidor em dois idiomas: erros no idioma do pedido, avisos no idioma de quem recebe,
// cargos e setores traduzidos ao mostrar, e o que se grava no banco sempre em português.
// Dicionário pequeno, só deste teste: o que se confere aqui é o caminho, não a tradução.
jest.mock('../src/shared/i18n/en.json', () => ({
  'Sessão não encontrada. Faça login novamente.': 'EN session',
  'Corpo da requisição inválido': 'EN body',
  'Muitas tentativas de login. Tente novamente em 15 minutos.': 'EN attempts',
  '1ª Secretária': 'EN 1st Secretary',
  Secretaria: 'EN Secretary office',
  '{0} pediu o cargo de {1}': '{0} EN requested {1}',
  'Aprove ou recuse em Painel → Cargos.': 'EN approve',
  'Escreva o seu nome': 'EN enter name',
  'Culto de jovens': 'EN Youth service',
  'Mensagem da administração da Fourux': 'EN admin message',
  'Mensagem enviada a {0}': 'EN sent to {0}',
  'A sua conta foi reativada': 'EN reactivated',
  'Já pode usar a Fourux de novo.': 'EN use again',
  'Você agora faz parte da {0}': 'EN part of {0}',
  'A conta passou a jovem da comunidade': 'EN changed to youth',
  'Membro suspenso por 3 dias': 'EN suspended 3 days',
  '✨ {0} enviou uma palavra profética para você': 'EN word from {0}',
}));
jest.mock('../src/config/database', () => {
  const tables = { user: [], church: [], congregation: [], rollCall: [], visitor: [], notification: [], moderationAction: [], leaderVerification: [], report: [] };
  const match = (row, where = {}) => Object.entries(where).every(([k, v]) => {
    if (v instanceof Date) return row[k]?.getTime() === v.getTime();
    if (v && typeof v === 'object') return 'in' in v ? v.in.includes(row[k]) : true;
    return (row[k] ?? null) === v;
  });
  const model = (name) => ({
    findUnique: jest.fn(async ({ where }) => { const r = tables[name].find((x) => match(x, where)); return r ? { ...r } : null; }),
    findFirst: jest.fn(async ({ where }) => { const r = tables[name].find((x) => match(x, where)); return r ? { ...r } : null; }),
    findMany: jest.fn(async ({ where } = {}) => tables[name].filter((r) => match(r, where)).map((r) => ({ ...r }))),
    update: jest.fn(async ({ where, data }) => { const r = tables[name].find((x) => match(x, where)); return { ...Object.assign(r, data) }; }),
    updateMany: jest.fn(async ({ where, data }) => { const rows = tables[name].filter((x) => match(x, where)); rows.forEach((r) => Object.assign(r, data)); return { count: rows.length }; }),
    create: jest.fn(async ({ data }) => { const row = { id: `${name}${tables[name].length}`, ...data }; tables[name].push(row); return { ...row }; }),
    createMany: jest.fn(async ({ data }) => { tables[name].push(...data); return { count: data.length }; }),
  });
  const prisma = { tables, $transaction: jest.fn(async (ops) => Promise.all(ops)) };
  Object.keys(tables).forEach((n) => { prisma[n] = model(n); });
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/modules/points/points.service', () => ({ award: jest.fn(async () => null) }));
jest.mock('../src/modules/church/repositories/ChurchRepository', () => ({
  findById: jest.fn(async () => ({ id: 'c1', name: 'UMADBRÁS', leaderID: 'lider' })),
  getMemberById: jest.fn(async (id) => ({ id, name: 'Bia', role: 'member', status: 'active' })),
}));

const crypto = require('crypto');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const config = require('../src/config/environment');
const { getPrismaClient } = require('../src/config/database');
const { inLang, trData, languageMiddleware } = require('../src/shared/i18n');
const errorMiddleware = require('../src/shared/middlewares/error.middleware');
const { loginIpLimiter } = require('../src/shared/middlewares/rate-limit.middleware');
const { SECTORS } = require('../src/shared/utils/sector.util');
const cargos = require('../src/modules/cargos/cargo-title.service');
const door = require('../src/modules/congregations/door.service');
const checkin = require('../src/modules/congregations/checkin.service');
const visitors = require('../src/modules/congregations/visitor.service');
const conversations = require('../src/modules/conversations/conversation.service');
const ChurchService = require('../src/modules/church/services/ChurchService');
const CreateChurchDto = require('../src/modules/church/dtos/CreateChurchDto');

const { tables } = getPrismaClient();
const app = express();
app.use(express.json());
app.use(languageMiddleware);
app.post('/entrar', loginIpLimiter, (req, res) => res.status(401).json({ success: false }));
app.use('/api/admin', require('../src/routes/admin.routes'));
app.use('/api/cargos', require('../src/routes/cargo.routes'));
app.use(errorMiddleware);

const as = (id) => ({ Authorization: `Bearer ${jwt.sign({ id }, config.jwt.secret)}` });
const EN = { 'X-Idioma': 'en' };
const person = (id, extra = {}) => ({ id, name: id, email: `${id}@t.com`, role: 'member', status: 'active', churchId: 'c1', birthDate: new Date('2000-01-01'), language: null, ...extra });
const noticeTo = (id) => tables.notification.find((n) => n.userId === id);

beforeEach(() => {
  Object.values(tables).forEach((t) => { t.length = 0; });
  tables.church.push({ id: 'c1', name: 'UMADBRÁS', leaderID: 'lider' });
  tables.user.push(
    person('admin', { role: 'admin', churchId: null }), person('lider', { role: 'leader', language: 'pt' }),
    person('leader', { role: 'leader', language: 'en' }), person('antigo', { role: 'leader' }), person('ana'),
  );
});

describe('mensagens de erro', () => {
  test('em inglês com X-Idioma: en; em português sem ele ou com um idioma que não existe', async () => {
    expect((await request(app).get('/api/admin/users').set(EN)).body.message).toBe('EN session');
    expect((await request(app).get('/api/admin/users')).body.message).toBe('Sessão não encontrada. Faça login novamente.');
    expect((await request(app).get('/api/admin/users').set('X-Idioma', 'fr')).body.message).toBe('Sessão não encontrada. Faça login novamente.');
  });

  test('um corpo inválido (falha antes de se ler o idioma) também responde no idioma do cabeçalho', async () => {
    const send = (headers) => request(app).post('/api/cargos/request').set({ 'Content-Type': 'application/json', ...headers }).send('{"a":');
    expect((await send(EN)).body.message).toBe('EN body');
    expect((await send({})).body.message).toBe('Corpo da requisição inválido');
  });

  test('o aviso de muitas tentativas, guardado numa constante, também é traduzido', async () => {
    let last;
    for (let i = 0; i <= config.rateLimit.loginAttempts * 3; i += 1) last = await request(app).post('/entrar').set(EN);
    expect(last.status).toBe(429);
    expect(last.body.message).toBe('EN attempts');
    expect((await request(app).post('/entrar')).body.message).toBe('Muitas tentativas de login. Tente novamente em 15 minutos.');
  });
});

describe('avisos no idioma de quem recebe', () => {
  test('no mesmo envio, inglês para quem escolheu inglês e português para os outros (o idioma do pedido não conta)', async () => {
    for (const lang of ['en', 'pt']) {
      tables.notification.length = 0;
      await inLang(lang, () => cargos.requestTitle({ id: 'ana', name: 'Ana', churchId: 'c1' }, 'secretaria_1'));
      expect(noticeTo('leader')).toMatchObject({ title: 'Ana EN requested EN 1st Secretary', body: 'EN approve' });
      expect(noticeTo('lider')).toMatchObject({ title: 'Ana pediu o cargo de 1ª Secretária', body: 'Aprove ou recuse em Painel → Cargos.' });
      expect(noticeTo('antigo').title).toBe('Ana pediu o cargo de 1ª Secretária');
    }
  });

  test('mensagem da administração: título no idioma da pessoa, resposta no idioma do administrador', async () => {
    const send = (id, headers) => request(app).post(`/api/admin/users/${id}/message`).set({ ...as('admin'), ...headers }).send({ text: 'Olá' });
    expect((await send('leader', {})).body.message).toBe('Mensagem enviada a leader');
    expect((await send('ana', EN)).body.message).toBe('EN sent to ana');
    expect(noticeTo('leader')).toMatchObject({ title: 'EN admin message', body: 'Olá' });
    expect(noticeTo('ana')).toMatchObject({ title: 'Mensagem da administração da Fourux', body: 'Olá' });
  });

  test('conta reativada pelo administrador: cada pessoa recebe no seu idioma', async () => {
    const reactivate = (id, headers) => request(app).post(`/api/admin/users/${id}/moderation`).set({ ...as('admin'), ...headers }).send({ action: 'reactivate' });
    await reactivate('leader', {});
    await reactivate('ana', EN);
    expect(noticeTo('leader')).toMatchObject({ title: 'EN reactivated', body: 'EN use again' });
    expect(noticeTo('ana')).toMatchObject({ title: 'A sua conta foi reativada', body: 'Já pode usar a Fourux de novo.' });
  });
});

describe('cargos e setores', () => {
  test('o nome do cargo e o do setor saem no idioma do pedido', async () => {
    expect(cargos.labelOf('secretaria_1')).toBe('1ª Secretária');
    expect(inLang('en', () => cargos.labelOf('secretaria_1'))).toBe('EN 1st Secretary');
    expect(inLang('en', () => cargos.labelOf('nao_existe'))).toBeNull();
    expect(trData(SECTORS.secretaria.label)).toBe('Secretaria');
    expect(inLang('en', () => trData(SECTORS.secretaria.label))).toBe('EN Secretary office');
  });

  test('a lista de cargos para escolher vem traduzida, com o mesmo valor', async () => {
    const option = async (headers) => (await request(app).get('/api/cargos/options').set({ ...as('ana'), ...headers })).body.data.find((o) => o.value === 'secretaria_1');
    expect(await option(EN)).toEqual({ value: 'secretaria_1', label: 'EN 1st Secretary', panel: 'secretario' });
    expect(await option({})).toEqual({ value: 'secretaria_1', label: '1ª Secretária', panel: 'secretario' });
  });
});

describe('o que se grava continua em português', () => {
  test('a chamada criada pela porta grava "Culto de jovens" e devolve o título traduzido', async () => {
    tables.congregation.push({ id: 'g1', name: 'Waterbury', churchId: 'c1', latitude: 41.5, longitude: -73, locationSetById: 'lider' });
    const read = () => door.ticket({ congregationId: 'g1', key: door.doorKey('g1'), latitude: 41.5, longitude: -73, accuracy: 10 });
    expect((await inLang('en', read)).title).toBe('EN Youth service');
    expect(tables.rollCall).toHaveLength(1);
    expect(tables.rollCall[0].title).toBe('Culto de jovens');
    expect((await read()).title).toBe('Culto de jovens');
  });

  test('os códigos dos QR não mudam com o idioma (nem com o tempo: os QR já impressos valem)', () => {
    const key = crypto.createHmac('sha256', `${config.jwt.secret}:porta-qr`).update('g1').digest('base64url').slice(0, 22);
    expect(door.doorKey('g1')).toBe(key);
    expect(inLang('en', () => door.doorKey('g1'))).toBe(key);
    expect(inLang('en', () => checkin.sign('r1', 5))).toBe(checkin.sign('r1', 5));
    const { ticket } = inLang('en', () => checkin.ticketFor('r1'));
    expect(checkin.validTicket('r1', ticket)).toBe(true);
  });

  test('moderação do administrador: o motivo gravado fica em português e o aviso vai no idioma da pessoa', async () => {
    tables.user.push(person('novo', { role: 'leader', churchId: null, language: 'en' }));
    tables.leaderVerification.push({ id: 'v1', userId: 'novo', status: 'pending' });
    const res = await request(app).post('/api/admin/users/novo/moderation').set({ ...as('admin'), ...EN }).send({ action: 'make_member', churchId: 'c1' });
    expect(res.status).toBe(200);
    expect(tables.leaderVerification[0].reason).toBe('A conta passou a jovem da comunidade');
    expect(noticeTo('novo').title).toBe('EN part of UMADBRÁS');
  });

  test('o resultado da denúncia fica em português e traduz-se ao mostrar', async () => {
    tables.user.push(person('bia'));
    tables.report.push({ id: 'd1', churchId: 'c1', status: 'open' });
    await inLang('en', () => ChurchService.moderateMember('bia', 'c1', { action: 'suspend', days: 3, reportId: 'd1' }, { id: 'lider', role: 'leader', churchId: 'c1' }));
    expect(tables.report[0].resolution).toBe('Membro suspenso por 3 dias');
    expect(inLang('en', () => trData(tables.report[0].resolution))).toBe('EN suspended 3 days');
  });

  test('palavra profética em inglês: grava o versículo em português e cada um lê na sua Bíblia', async () => {
    tables.user.push(person('bia'));
    jest.spyOn(conversations, 'start').mockResolvedValue({ id: 'conv1' });
    const send = jest.spyOn(conversations, 'send').mockResolvedValue({ id: 'm1' });
    await inLang('en', () => conversations.sendProphetic({ id: 'ana', name: 'Ana' }, 'bia', { content: 'God is with you', verse: { book: 'PSA', chapter: 23, verse: 1 } }));
    await inLang('pt', () => conversations.sendProphetic({ id: 'ana', name: 'Ana' }, 'leader', { content: 'Deus está contigo', verse: { book: 'PSA', chapter: 23, verse: 1 } }));
    const saved = send.mock.calls[0][3];
    expect(saved.verseRef).toBe('Salmos 23:1');
    expect(send.mock.calls[1][3]).toEqual(saved);
    expect(noticeTo('bia')).toMatchObject({ title: '✨ Ana enviou uma palavra profética para você', body: 'Salmos 23:1' });
    expect(noticeTo('leader')).toMatchObject({ title: 'EN word from Ana', body: 'Psalm 23:1' });
    const message = { id: 'm1', senderId: 'ana', ...saved };
    expect(conversations.formatMessage(message, 'bia')).toMatchObject(saved);
    const english = inLang('en', () => conversations.formatMessage(message, 'leader'));
    expect(english.verseRef).toBe('Psalm 23:1');
    expect(english.verseText).toMatch(/shepherd/i);
  });

  test('dias de culto: valem os nomes em português, em qualquer idioma', () => {
    const dto = new CreateChurchDto({ name: 'Mocidade', cultosDias: ['terça', 'sábado'] });
    expect(inLang('en', () => dto.validate())).toBe(true);
  });
});

test('visitante sem nome: o aviso sai no idioma do pedido', async () => {
  const send = () => visitors.registerFromQr({ id: 'r1', churchId: 'c1' }, { name: '' });
  await expect(inLang('en', send)).rejects.toThrow('EN enter name');
  await expect(send()).rejects.toThrow('Escreva o seu nome');
  await expect(visitors.registerFromQr({ id: 'r1', churchId: 'c1' }, { name: 'x'.repeat(61) })).rejects.toThrow('O seu nome: no máximo 60 letras');
});
