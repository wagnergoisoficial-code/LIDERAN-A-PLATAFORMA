// Bíblia: lista de livros igual à do site, divisão do texto para a voz e gravação do áudio (sem base de dados real)
const fs = require('fs');
const path = require('path');

jest.mock('../src/config/database', () => {
  const store = { audio: [], usage: {}, marks: [] };
  const same = (m, w) => Object.entries(w).every(([k, v]) => m[k] === v);
  const prisma = {
    store,
    user: {
      findUnique: jest.fn(async ({ where }) => ({ id: where.id, name: 'Ana', email: 'a@t.com', role: 'member', churchId: null, status: 'active' })),
    },
    $transaction: jest.fn(async (ops) => Promise.all(ops)),
    bibleMark: {
      findMany: jest.fn(async ({ where, orderBy }) => {
        const rows = store.marks.filter((m) => same(m, where)).map((m) => ({ ...m }));
        return orderBy?.verse ? rows.sort((a, b) => a.verse - b.verse) : rows;
      }),
      upsert: jest.fn(async ({ where, update, create }) => {
        const key = where.userId_book_chapter_verse;
        const found = store.marks.find((m) => same(m, key));
        if (found) Object.assign(found, update, { updatedAt: new Date() });
        else store.marks.push({ color: null, note: null, ...create, updatedAt: new Date() });
        return {};
      }),
      deleteMany: jest.fn(async ({ where }) => {
        store.marks = store.marks.filter((m) => !same(m, where));
        return {};
      }),
    },
    bibleAudio: {
      findUnique: jest.fn(async ({ where }) => {
        const k = where.book_chapter_voice_part;
        return store.audio.find((a) => a.book === k.book && a.chapter === k.chapter && a.voice === k.voice && a.part === k.part) || null;
      }),
      create: jest.fn(async ({ data }) => {
        const row = { id: `a${store.audio.length}`, lastUsedAt: new Date(), ...data };
        store.audio.push(row);
        return row;
      }),
      update: jest.fn(async () => ({})),
      aggregate: jest.fn(async () => ({ _sum: { size: store.audio.reduce((n, a) => n + a.size, 0) } })),
      findMany: jest.fn(async () => store.audio.map((a) => ({ id: a.id, size: a.size }))),
      deleteMany: jest.fn(async ({ where }) => {
        store.audio = store.audio.filter((a) => !where.id.in.includes(a.id));
        return { count: 0 };
      }),
    },
    bibleTtsUsage: {
      findUnique: jest.fn(async ({ where }) => (store.usage[where.month] === undefined ? null : { month: where.month, chars: store.usage[where.month] })),
      upsert: jest.fn(async ({ where, create, update }) => {
        store.usage[where.month] = store.usage[where.month] === undefined ? create.chars : store.usage[where.month] + update.chars.increment;
        return {};
      }),
    },
  };
  return { getPrismaClient: () => prisma };
});

const config = require('../src/config/environment');
const { getPrismaClient } = require('../src/config/database');
const { BOOKS } = require('../src/modules/bible/books');
const { getChapter } = require('../src/modules/bible/bible-text');
const tts = require('../src/modules/bible/tts.service');
const marks = require('../src/modules/bible/marks.service');

const fakeGoogle = () => jest.fn(async (url, init) => {
  const body = JSON.parse(init.body);
  return { ok: true, json: async () => ({ audioContent: Buffer.from(`[${body.input.text.length}]`).toString('base64') }) };
});

beforeEach(() => {
  const { store } = getPrismaClient();
  store.audio = [];
  store.usage = {};
  store.marks = [];
  config.bible.ttsApiKey = 'chave-de-teste';
  config.bible.ttsMonthlyChars = 900000;
  config.bible.audioCacheMb = 150;
});

describe('livros', () => {
  test('a lista do servidor é igual à do site (códigos, nomes e capítulos)', () => {
    const site = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'src', 'lib', 'bible.ts'), 'utf8');
    const fromSite = [...site.matchAll(/\['([0-9A-Z]{3})', '([^']+)', (\d+)\]/g)].map((m) => [m[1], m[2], Number(m[3])]);
    expect(fromSite).toEqual(BOOKS.map((b) => [b.id, b.name, b.chapters]));
  });

  test('todos os capítulos existem nos ficheiros da Bíblia Livre', () => {
    for (const book of BOOKS) {
      expect(getChapter(book.id, book.chapters)?.verses.length).toBeGreaterThan(0);
      expect(getChapter(book.id, book.chapters + 1)).toBeNull();
    }
    expect(getChapter('JHN', 3).verses.find((v) => v.verse === 16).text).toMatch(/^Porque Deus amou ao mundo/);
    expect(getChapter('XYZ', 1)).toBeNull();
    expect(getChapter('JHN', 0)).toBeNull();
    expect(getChapter('JHN', '3abc')).toBeNull();
  });
});

describe('divisão do texto para a voz', () => {
  test('nenhum pedido passa do limite e nada se perde', () => {
    const { verses, book, chapter } = getChapter('PSA', 119);
    const script = tts.chapterScript({ book, chapter, verses });
    const chunks = tts.splitForSynthesis(script);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(Buffer.byteLength(chunk, 'utf8')).toBeLessThanOrEqual(4500);
    expect(chunks.join(' ')).toBe(script.join(' '));
  });

  test('um trecho enorme é cortado entre palavras', () => {
    const giant = Array.from({ length: 3000 }, (_, i) => `palavra${i}`).join(' ');
    const chunks = tts.splitForSynthesis([giant], 1000);
    for (const chunk of chunks) expect(Buffer.byteLength(chunk, 'utf8')).toBeLessThanOrEqual(1000);
    expect(chunks.join(' ')).toBe(giant);
  });
});

describe('áudio dos capítulos', () => {
  test('sem chave do Google, responde que a voz está desligada', async () => {
    config.bible.ttsApiKey = '';
    await expect(tts.getChapterAudio('JHN', 3)).rejects.toMatchObject({ statusCode: 503, code: 'TTS_OFF' });
  });

  test('capítulo inválido é recusado antes de chamar o Google', async () => {
    const google = fakeGoogle();
    await expect(tts.getChapterAudio('JHN', 99, { fetchImpl: google })).rejects.toMatchObject({ statusCode: 400 });
    expect(google).not.toHaveBeenCalled();
  });

  test('o capítulo é lido em partes: a primeira curta, nenhuma corta versículos, nada se perde', () => {
    for (const [b, c] of [['JHN', 3], ['PSA', 119], ['PSA', 117], ['EST', 8]]) {
      const { verses, book, chapter } = getChapter(b, c);
      const script = tts.chapterScript({ book, chapter, verses });
      const parts = tts.planParts(script);
      // Contínuas, do título ao último versículo
      expect(parts[0].start).toBe(0);
      parts.forEach((p, i) => { if (i) expect(p.start).toBe(parts[i - 1].end); });
      expect(parts[parts.length - 1].end).toBe(script.length);
      // A primeira leva o título e pelo menos um versículo, e é curta (a voz começa depressa)
      expect(parts[0].end).toBeGreaterThanOrEqual(2);
      if (parts[0].end > 2) expect(script.slice(0, parts[0].end).join(' ').length).toBeLessThanOrEqual(450);
      for (const p of parts) {
        const text = script.slice(p.start, p.end).join(' ');
        if (p.end - p.start > 1) expect(text.length).toBeLessThanOrEqual(1300);
        expect(Buffer.byteLength(text, 'utf8')).toBeLessThanOrEqual(4500);
      }
      const plan = tts.getChapterPlan(b, c).parts;
      expect(plan[0].from).toBe(verses[0].verse);
      expect(plan[plan.length - 1].to).toBe(verses[verses.length - 1].verse);
    }
  });

  test('parte que não existe é recusada antes de chamar o Google', async () => {
    const google = fakeGoogle();
    const total = tts.getChapterPlan('JHN', 3).parts.length;
    await expect(tts.getChapterAudio('JHN', 3, { part: total, fetchImpl: google })).rejects.toMatchObject({ statusCode: 400 });
    await expect(tts.getChapterAudio('JHN', 3, { part: 'x', fetchImpl: google })).rejects.toMatchObject({ statusCode: 400 });
    expect(google).not.toHaveBeenCalled();
  });

  test('o Google demorou: tenta mais uma vez e a voz sai', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const ok = fakeGoogle();
    let first = true;
    const google = jest.fn(async (...args) => {
      if (first) { first = false; const e = new Error('The operation was aborted due to timeout'); e.name = 'TimeoutError'; throw e; }
      return ok(...args);
    });
    const audio = await tts.getChapterAudio('MRK', 4, { fetchImpl: google });
    expect(audio.data.length).toBeGreaterThan(0);
    expect(google).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });

  test('o Google demorou duas vezes: aviso de voz indisponível (503), não erro do servidor', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const google = jest.fn(async () => { const e = new Error('timeout'); e.name = 'TimeoutError'; throw e; });
    await expect(tts.getChapterAudio('ROM', 8, { fetchImpl: google })).rejects.toMatchObject({ statusCode: 503, code: 'TTS_FAILED' });
    expect(google).toHaveBeenCalledTimes(2);
    expect(getPrismaClient().store.audio.length).toBe(0);
    spy.mockRestore();
  });

  test('grava cada parte na primeira vez, reutiliza depois e conta as letras do mês', async () => {
    const google = fakeGoogle();
    const first = await tts.getChapterAudio('JHN', 3, { fetchImpl: google });
    expect(first.mimeType).toBe('audio/mpeg');
    const calls = google.mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    // A chave vai no cabeçalho, nunca no endereço
    expect(google.mock.calls[0][0]).not.toMatch(/key=/);
    expect(google.mock.calls[0][1].headers['X-Goog-Api-Key']).toBe('chave-de-teste');
    expect(JSON.parse(google.mock.calls[0][1].body).voice.name).toBe(config.bible.ttsVoice);

    const again = await tts.getChapterAudio('JHN', 3, { fetchImpl: google });
    expect(google.mock.calls.length).toBe(calls);
    expect(Buffer.compare(again.data, first.data)).toBe(0);

    // A segunda parte é outra gravação
    const second = await tts.getChapterAudio('JHN', 3, { part: 1, fetchImpl: google });
    expect(second.data.length).toBeGreaterThan(0);
    expect(getPrismaClient().store.audio.map((a) => a.part).sort()).toEqual([0, 1]);

    const month = new Date().toISOString().slice(0, 7);
    const { verses, book, chapter } = getChapter('JHN', 3);
    const script = tts.chapterScript({ book, chapter, verses });
    const [p0, p1] = tts.planParts(script);
    expect(getPrismaClient().store.usage[month]).toBe(
      script.slice(p0.start, p0.end).join(' ').length + script.slice(p1.start, p1.end).join(' ').length,
    );
  });

  test('dois pedidos ao mesmo tempo gravam a parte uma só vez', async () => {
    const google = fakeGoogle();
    await Promise.all([tts.getChapterAudio('ROM', 8, { fetchImpl: google }), tts.getChapterAudio('ROM', 8, { fetchImpl: google })]);
    expect(getPrismaClient().store.audio.length).toBe(1);
  });

  test('com o limite do mês gasto, não chama o Google', async () => {
    const google = fakeGoogle();
    config.bible.ttsMonthlyChars = 100;
    await expect(tts.getChapterAudio('JHN', 1, { fetchImpl: google })).rejects.toMatchObject({ statusCode: 503, code: 'TTS_LIMIT' });
    expect(google).not.toHaveBeenCalled();
  });

  test('erro do Google vira aviso de voz indisponível, sem gravar nada', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const google = jest.fn(async () => ({ ok: false, status: 403, json: async () => ({ error: { message: 'API key not valid' } }) }));
    await expect(tts.getChapterAudio('GEN', 1, { fetchImpl: google })).rejects.toMatchObject({ statusCode: 503, code: 'TTS_FAILED' });
    expect(getPrismaClient().store.audio.length).toBe(0);
    spy.mockRestore();
  });

  test('acima do espaço máximo, apaga os áudios mais antigos', async () => {
    config.bible.audioCacheMb = 0;
    const google = fakeGoogle();
    await tts.getChapterAudio('JHN', 1, { fetchImpl: google });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(getPrismaClient().store.audio.length).toBe(0);
  });
});

describe('grifos e anotações (regras)', () => {
  const ana = { id: 'ana' };
  const bia = { id: 'bia' };

  test('grifa, troca a cor, anota e limpa', async () => {
    let list = await marks.highlight(ana, { book: 'jhn', chapter: '3', verses: [16, 17, 16], color: 'amarelo' });
    expect(list.map((m) => [m.book, m.verse, m.color])).toEqual([['JHN', 16, 'amarelo'], ['JHN', 17, 'amarelo']]);
    list = await marks.highlight(ana, { book: 'JHN', chapter: 3, verses: [17], color: 'azul' });
    expect(list.find((m) => m.verse === 17).color).toBe('azul');
    list = await marks.annotate(ana, { book: 'JHN', chapter: 3, verse: 16, note: '  meu versículo  ' });
    expect(list.find((m) => m.verse === 16)).toMatchObject({ color: 'amarelo', note: 'meu versículo' });
    list = await marks.highlight(ana, { book: 'JHN', chapter: 3, verses: [16, 17], color: null });
    expect(list).toEqual([expect.objectContaining({ verse: 16, color: null, note: 'meu versículo' })]);
    list = await marks.annotate(ana, { book: 'JHN', chapter: 3, verse: 16, note: '' });
    expect(list).toEqual([]);
  });

  test('cada pessoa só vê os seus', async () => {
    await marks.highlight(ana, { book: 'ROM', chapter: 8, verses: [28], color: 'verde' });
    expect(await marks.list(bia, { book: 'ROM', chapter: 8 })).toEqual([]);
    expect((await marks.list(ana, {})).map((m) => m.verse)).toEqual([28]);
  });

  test('recusa dados inválidos sem tocar na base', async () => {
    const before = getPrismaClient().bibleMark.upsert.mock.calls.length;
    const bad = [
      () => marks.highlight(ana, { book: 'XYZ', chapter: 1, verses: [1], color: 'amarelo' }),
      () => marks.highlight(ana, { book: 'JHN', chapter: 22, verses: [1], color: 'amarelo' }),
      () => marks.highlight(ana, { book: 'JHN', chapter: 3, verses: [99], color: 'amarelo' }),
      () => marks.highlight(ana, { book: 'JHN', chapter: 3, verses: [], color: 'amarelo' }),
      () => marks.highlight(ana, { book: 'JHN', chapter: 3, verses: [16], color: 'preto' }),
      () => marks.highlight(ana, { book: 'JHN', chapter: 3, verses: Array.from({ length: 201 }, (_, i) => i + 1), color: 'azul' }),
      () => marks.annotate(ana, { book: 'JHN', chapter: 3, verse: 16, note: 'x'.repeat(2001) }),
      () => marks.list(ana, { book: 'JHN', chapter: 'abc' }),
    ];
    for (const run of bad) await expect(run()).rejects.toMatchObject({ statusCode: 400 });
    expect(getPrismaClient().bibleMark.upsert.mock.calls.length).toBe(before);
  });
});

describe('rotas /api/bible (HTTP)', () => {
  const express = require('express');
  const request = require('supertest');
  const jwt = require('jsonwebtoken');
  const errorMiddleware = require('../src/shared/middlewares/error.middleware');
  const app = express();
  app.use(express.json());
  app.use('/api/bible', require('../src/routes/bible.routes'));
  app.use(errorMiddleware);
  const token = jwt.sign({ id: 'ana' }, config.jwt.secret);
  const auth = { Authorization: `Bearer ${token}` };

  test('sem sessão: 401', async () => {
    expect((await request(app).get('/api/bible/marks')).status).toBe(401);
    expect((await request(app).get('/api/bible/audio/JHN/3')).status).toBe(401);
  });

  test('grifar e ler pelos endereços da API', async () => {
    const put = await request(app).put('/api/bible/marks/highlight').set(auth).send({ book: 'JHN', chapter: 3, verses: [16], color: 'rosa' });
    expect(put.status).toBe(200);
    expect(put.body.data.marks).toEqual([expect.objectContaining({ verse: 16, color: 'rosa' })]);
    const all = await request(app).get('/api/bible/marks').set(auth);
    expect(all.body.data.marks.map((m) => m.verse)).toEqual([16]);
    expect((await request(app).put('/api/bible/marks/note').set(auth).send({ book: 'JHN', chapter: 3, verse: 500, note: 'x' })).status).toBe(400);
  });

  test('áudio desligado: 503 com code TTS_OFF; ligado: MP3', async () => {
    config.bible.ttsApiKey = '';
    const off = await request(app).get('/api/bible/audio/JHN/3').set(auth);
    expect(off.status).toBe(503);
    expect(off.body.code).toBe('TTS_OFF');

    config.bible.ttsApiKey = 'chave-de-teste';
    const realFetch = global.fetch;
    global.fetch = fakeGoogle();
    try {
      const on = await request(app).get('/api/bible/audio/JHN/3').set(auth);
      expect(on.status).toBe(200);
      expect(on.headers['content-type']).toBe('audio/mpeg');
      expect(on.body.length).toBeGreaterThan(0);
    } finally {
      global.fetch = realFetch;
    }
  });
});
