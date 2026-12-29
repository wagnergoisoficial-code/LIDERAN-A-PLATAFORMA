// Bíblia em duas línguas: a leitura pode ser noutra língua que a da plataforma, e o inglês toca a gravação de uma pessoa
const mockSpaces = { on: false, files: new Map(), put: jest.fn(), head: jest.fn() };
jest.mock('../src/shared/utils/spaces.util', () => ({
  configured: () => mockSpaces.on,
  head: (key) => mockSpaces.head(key),
  put: (key, body, type) => mockSpaces.put(key, body, type),
  publicUrl: (key) => `https://guardado.exemplo/${key}`,
}));
jest.mock('../src/config/database', () => ({
  getPrismaClient: () => ({
    user: { findUnique: async ({ where }) => ({ id: where.id, name: 'Ana', email: 'a@t.com', role: 'member', churchId: null, status: 'active' }) },
  }),
}));

const { BOOKS } = require('../src/modules/bible/books');
const { getChapter } = require('../src/modules/bible/bible-text');
const { inLang } = require('../src/shared/i18n');
const config = require('../src/config/environment');

const mp3 = (bytes = 50000, type = 'audio/mpeg', ok = true) => jest.fn(async () => ({
  ok, status: ok ? 200 : 404, headers: { get: (name) => (name === 'content-type' ? type : null) }, arrayBuffer: async () => new ArrayBuffer(bytes),
}));

let recordings;
beforeEach(() => {
  mockSpaces.on = false;
  mockSpaces.files.clear();
  mockSpaces.head.mockReset().mockImplementation(async (key) => (mockSpaces.files.has(key) ? { size: mockSpaces.files.get(key) } : null));
  mockSpaces.put.mockReset().mockImplementation(async (key, body) => { mockSpaces.files.set(key, body.length); });
  jest.isolateModules(() => { recordings = require('../src/modules/bible/recordings.service'); });
});

describe('texto na língua da leitura', () => {
  test('a língua dada vale mais do que a da plataforma', () => {
    expect(inLang('pt', () => getChapter('JHN', 3, 'en')).book.name).toBe('John');
    expect(inLang('en', () => getChapter('JHN', 3, 'pt')).book.name).toBe('João');
    expect(inLang('en', () => getChapter('JHN', 3)).book.name).toBe('John');
    expect(getChapter('JHN', 3, 'xx').book.name).toBe('João');
  });
  test('as duas línguas têm os mesmos 1189 capítulos', () => {
    let total = 0;
    for (const book of BOOKS) {
      for (let c = 1; c <= book.chapters; c += 1) {
        expect(getChapter(book.id, c, 'en').verses.length).toBeGreaterThan(0);
        expect(getChapter(book.id, c, 'pt').verses.length).toBeGreaterThan(0);
        total += 1;
      }
    }
    expect(total).toBe(1189);
  });
});

describe('gravações', () => {
  test('nomes dos arquivos iguais aos da lista de origem', async () => {
    const file = async (book, chapter) => (await recordings.find(book, chapter, 'en')).url.split('/').pop();
    // Conferidos na lista de openbible.com/audio/souer em 29/12/2026
    for (const [book, chapter, name] of [
      ['GEN', 1, 'BSB_01_Gen_001.mp3'], ['1SA', 14, 'BSB_09_1Sa_014.mp3'], ['PSA', 150, 'BSB_19_Psa_150.mp3'], ['SNG', 1, 'BSB_22_Sng_001.mp3'],
      ['EZK', 48, 'BSB_26_Ezk_048.mp3'], ['JOL', 3, 'BSB_29_Jol_003.mp3'], ['NAM', 3, 'BSB_34_Nam_003.mp3'], ['MRK', 16, 'BSB_41_Mrk_016.mp3'],
      ['JHN', 3, 'BSB_43_Jhn_003.mp3'], ['PHP', 4, 'BSB_50_Php_004.mp3'], ['PHM', 1, 'BSB_57_Phm_001.mp3'], ['JAS', 5, 'BSB_59_Jas_005.mp3'],
      ['3JN', 1, 'BSB_64_3Jn_001.mp3'], ['REV', 22, 'BSB_66_Rev_022.mp3'],
    ]) expect(await file(book, chapter)).toBe(name);
  });

  test('sem gravação na língua, ou com capítulo que não existe: nada', async () => {
    expect(await recordings.find('JHN', 3, 'pt')).toBeNull();
    expect(await recordings.find('JHN', 22, 'en')).toBeNull();
    expect(await recordings.find('../x', 1, 'en')).toBeNull();
  });

  test('sem Spaces, toca da origem e não copia nada', async () => {
    const fetchImpl = mp3();
    expect((await recordings.find('JHN', 3, 'en', { fetchImpl })).url).toBe('https://openbible.com/audio/souer/BSB_43_Jhn_003.mp3');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test('com Spaces: a primeira vez toca da origem e guarda; depois toca da cópia', async () => {
    mockSpaces.on = true;
    const fetchImpl = mp3();
    const [a, b] = await Promise.all([recordings.find('JHN', 3, 'en', { fetchImpl }), recordings.find('JHN', 3, 'en', { fetchImpl })]);
    expect([a.url, b.url].every((url) => url.startsWith('https://openbible.com/'))).toBe(true);
    await recordings.settled();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(mockSpaces.put).toHaveBeenCalledWith('biblia/en-souer/BSB_43_Jhn_003.mp3', expect.any(Buffer), 'audio/mpeg');
    expect((await recordings.find('JHN', 3, 'en', { fetchImpl })).url).toBe('https://guardado.exemplo/biblia/en-souer/BSB_43_Jhn_003.mp3');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  test('origem com erro, página em vez de áudio ou arquivo minúsculo: não guarda, e a leitura segue da origem', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockSpaces.on = true;
    const bad = [mp3(50000, 'audio/mpeg', false), mp3(50000, 'text/html'), mp3(100)];
    for (let i = 0; i < bad.length; i += 1) {
      expect((await recordings.find('JHN', i + 1, 'en', { fetchImpl: bad[i] })).url).toMatch(/^https:\/\/openbible\.com\//);
      await recordings.settled();
      // Não insiste logo a seguir
      await recordings.find('JHN', i + 1, 'en', { fetchImpl: bad[i] });
      await recordings.settled();
      expect(bad[i]).toHaveBeenCalledTimes(1);
    }
    expect(mockSpaces.put).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  test('Spaces fora do ar: toca da origem', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockSpaces.on = true;
    mockSpaces.head.mockRejectedValue(new Error('fora do ar'));
    expect((await recordings.find('JHN', 3, 'en', { fetchImpl: mp3() })).url).toMatch(/^https:\/\/openbible\.com\//);
    spy.mockRestore();
  });
});

describe('rota do plano do áudio', () => {
  const express = require('express');
  const request = require('supertest');
  const jwt = require('jsonwebtoken');
  const { languageMiddleware } = require('../src/shared/i18n');
  const app = express();
  app.use(languageMiddleware);
  app.use('/api/bible', require('../src/routes/bible.routes'));
  app.use(require('../src/shared/middlewares/error.middleware'));
  const auth = { Authorization: `Bearer ${jwt.sign({ id: 'ana' }, config.jwt.secret)}` };
  const plan = async (query, headers = {}) => (await request(app).get(`/api/bible/audio/JHN/3/plan${query}`).set({ ...auth, ...headers })).body.data;

  test('inglês com gravação: uma parte, com o endereço e quem lê', async () => {
    expect(await plan('?lang=en&gravacao=1')).toEqual({
      narrator: 'Bob Souer', parts: [{ from: 1, to: 36, url: 'https://openbible.com/audio/souer/BSB_43_Jhn_003.mp3' }],
    });
  });
  test('português, ou quem não pede gravação (página antiga aberta): as partes de hoje', async () => {
    for (const data of [await plan('?lang=pt&gravacao=1'), await plan('?lang=en'), await plan('', { 'X-Idioma': 'en' }), await plan('')]) {
      expect(data.narrator).toBeUndefined();
      expect(data.parts.length).toBeGreaterThan(1);
      expect(data.parts.some((part) => part.url)).toBe(false);
    }
  });
});
