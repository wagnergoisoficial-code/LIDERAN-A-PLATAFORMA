// Bíblia pessoal: cada pessoa grifa e anota os seus versículos, e ninguém mais os vê
const App = require('../../src/app');
const { disconnectPrisma } = require('../../src/config/database');
const config = require('../../src/config/environment');

const stamp = Date.now();
let server;
let BASE;

const call = async (method, path, token, body) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch { /* sem corpo */ }
  return { status: res.status, ...json };
};

const register = async (key) => (await call('POST', '/auth/register', null, {
  name: `Leitor ${key}`, email: `bib${key}${stamp}@t.com`, password: 'Senha1234', confirmPassword: 'Senha1234',
})).data.token;

const s = {};

beforeAll(async () => {
  server = new App().getApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  BASE = `http://127.0.0.1:${server.address().port}/api`;
  s.ana = await register('ana');
  s.bia = await register('bia');
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await disconnectPrisma();
});

const chapterMarks = async (token, book = 'JHN', chapter = 3) =>
  (await call('GET', `/bible/marks?book=${book}&chapter=${chapter}`, token)).data.marks;

describe('Bíblia pessoal', () => {
  test('sem sessão não há acesso', async () => {
    expect((await call('GET', '/bible/marks')).status).toBe(401);
    expect((await call('PUT', '/bible/marks/highlight', null, { book: 'JHN', chapter: 3, verses: [16], color: 'amarelo' })).status).toBe(401);
  });

  test('grifa vários versículos com uma cor e tira o grifo depois', async () => {
    const res = await call('PUT', '/bible/marks/highlight', s.ana, { book: 'jhn', chapter: 3, verses: [16, 17], color: 'amarelo' });
    expect(res.status).toBe(200);
    expect(res.data.marks.map((m) => [m.book, m.verse, m.color])).toEqual([['JHN', 16, 'amarelo'], ['JHN', 17, 'amarelo']]);

    await call('PUT', '/bible/marks/highlight', s.ana, { book: 'JHN', chapter: 3, verses: [17], color: null });
    expect((await chapterMarks(s.ana)).map((m) => m.verse)).toEqual([16]);
  });

  test('anotação fica junto do grifo e apagar a anotação não apaga o grifo', async () => {
    const res = await call('PUT', '/bible/marks/note', s.ana, { book: 'JHN', chapter: 3, verse: 16, note: '  Versículo do meu batismo  ' });
    expect(res.status).toBe(200);
    expect(res.data.marks[0]).toMatchObject({ verse: 16, color: 'amarelo', note: 'Versículo do meu batismo' });

    await call('PUT', '/bible/marks/note', s.ana, { book: 'JHN', chapter: 3, verse: 16, note: '' });
    expect(await chapterMarks(s.ana)).toEqual([expect.objectContaining({ verse: 16, color: 'amarelo', note: null })]);
  });

  test('anotação sem grifo, e sem nada o registo desaparece', async () => {
    await call('PUT', '/bible/marks/note', s.ana, { book: 'PSA', chapter: 23, verse: 1, note: 'Salmo da minha avó' });
    expect(await chapterMarks(s.ana, 'PSA', 23)).toEqual([expect.objectContaining({ verse: 1, color: null, note: 'Salmo da minha avó' })]);
    await call('PUT', '/bible/marks/note', s.ana, { book: 'PSA', chapter: 23, verse: 1, note: '   ' });
    expect(await chapterMarks(s.ana, 'PSA', 23)).toEqual([]);
  });

  test('a lista de toda a Bíblia traz só os da própria pessoa', async () => {
    await call('PUT', '/bible/marks/highlight', s.bia, { book: 'ROM', chapter: 8, verses: [28], color: 'verde' });
    const ana = (await call('GET', '/bible/marks', s.ana)).data.marks;
    const bia = (await call('GET', '/bible/marks', s.bia)).data.marks;
    expect(ana.every((m) => m.book !== 'ROM')).toBe(true);
    expect(bia.map((m) => [m.book, m.chapter, m.verse])).toEqual([['ROM', 8, 28]]);
    expect(await chapterMarks(s.bia)).toEqual([]);
    // A resposta não expõe identificadores de outras pessoas
    expect(Object.keys(bia[0]).sort()).toEqual(['book', 'chapter', 'color', 'note', 'updatedAt', 'verse']);
  });

  test('recusa livro, capítulo, versículo, cor e anotação inválidos', async () => {
    const bad = [
      ['/bible/marks/highlight', { book: 'XYZ', chapter: 1, verses: [1], color: 'amarelo' }],
      ['/bible/marks/highlight', { book: 'JHN', chapter: 22, verses: [1], color: 'amarelo' }],
      ['/bible/marks/highlight', { book: 'JHN', chapter: 3, verses: [99], color: 'amarelo' }],
      ['/bible/marks/highlight', { book: 'JHN', chapter: 3, verses: [], color: 'amarelo' }],
      ['/bible/marks/highlight', { book: 'JHN', chapter: 3, verses: [16], color: 'preto' }],
      ['/bible/marks/note', { book: 'JHN', chapter: 3, verse: 16, note: 'x'.repeat(2001) }],
    ];
    for (const [path, body] of bad) expect((await call('PUT', path, s.ana, body)).status).toBe(400);
    expect((await call('GET', '/bible/marks?book=JHN&chapter=abc', s.ana)).status).toBe(400);
  });

  test('sem chave do Google, o áudio responde 503 TTS_OFF (o site usa a voz do aparelho)', async () => {
    config.bible.ttsApiKey = '';
    const res = await call('GET', '/bible/audio/JHN/3', s.ana);
    expect(res.status).toBe(503);
    expect(res.code).toBe('TTS_OFF');
  });
});
