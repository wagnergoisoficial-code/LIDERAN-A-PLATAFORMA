// O inglês do Quiz da Bíblia: confere cada pergunta no texto da Berean Bible que a Fourux usa,
// no espírito de quiz-perguntas.unit.test.js, e confere que o serviço responde no idioma do pedido.
jest.mock('../src/config/database', () => {
  const rounds = [];
  const prisma = {
    rounds,
    user: { findUnique: async () => null },
    pointEvent: { aggregate: async () => ({ _sum: { points: 0 } }) },
    quizRound: {
      findFirst: async ({ where }) => (where.id ? { ...rounds.find((r) => r.id === where.id) } : null),
      groupBy: async () => [],
      updateMany: async () => ({ count: 1 }),
      update: async () => ({}),
      create: async ({ data }) => { const row = { id: `r${rounds.length}`, results: '[]', current: 0, correct: 0, points: 0, finishedAt: null, ...data }; rounds.push(row); return { ...row }; },
    },
    quizAnswer: { findMany: async () => [], upsert: async () => ({}) },
  };
  return { getPrismaClient: () => prisma };
});

const { getPrismaClient } = require('../src/config/database');
const { QUESTIONS } = require('../src/modules/games/quiz-questions');
const EN = require('../src/modules/games/quiz-questions.en');
const quiz = require('../src/modules/games/quiz.service');
const { BOOKS, bookName } = require('../src/modules/bible/books');
const { getChapter } = require('../src/modules/bible/bible-text');
const { inLang, trData } = require('../src/shared/i18n');

const english = (fn) => inLang('en', fn);
const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const nameOf = (book) => english(() => bookName(book));
const bookByName = (name) => BOOKS.find((b) => nameOf(b) === name);
const verseEn = (ref) => english(() => quiz.verseOf(ref));
const bookText = (book) => {
  const parts = [];
  for (let c = 1; c <= book.chapters; c += 1) parts.push(...(english(() => getChapter(book.id, c))?.verses || []).map((v) => v.text));
  return norm(parts.join(' '));
};
// "Psalm 37:5" → texto do versículo em inglês (ou null)
const labelText = (label) => {
  const m = /^(.+) (\d+):(\d+)$/.exec(label);
  const book = m && bookByName(m[1].replace(/^Psalm$/, 'Psalms'));
  const v = book && english(() => getChapter(book.id, Number(m[2])))?.verses.find((x) => x.verse === Number(m[3]));
  return v ? norm(v.text) : null;
};
const all = QUESTIONS.map((q) => [q.id, q, EN[q.id]]);

// Só letras inglesas, e nenhuma palavra que só existe em português
const PLAIN = /^[\x20-\x7e]+$/;
const PORTUGUESE = /\b(que|quem|qual|quais|quantos|quantas|onde|em|de|da|dos|das|com|sem|para|por|uma|um|os|nao|seu|sua|ele|ela|disse|livro|carta|rei|filho|deus|jesus cristo|senhor|jo|joao|pedro|paulo|davi|moises|maria|salmos?|anos|dias)\b/;

describe('quiz em inglês: o banco', () => {
  test('todo id tem inglês, e não sobra nenhum', () => {
    expect(Object.keys(EN).sort()).toEqual(QUESTIONS.map((q) => q.id).sort());
  });

  test('os enunciados não se repetem', () => {
    expect(new Set(Object.values(EN).map((q) => norm(q.q))).size).toBe(QUESTIONS.length);
  });

  test.each(all)('%s: formato certo', (id, q, en) => {
    expect(en.options).toHaveLength(q.options.length);
    expect(new Set(en.options.map(norm)).size).toBe(q.options.length);
    expect(en.q.length).toBeLessThanOrEqual(140);
    en.options.forEach((o) => expect(o.length).toBeLessThanOrEqual(60));
    expect(en.check.length).toBeGreaterThan(0);
    if (q.note) expect(en.note).toBeTruthy();
    for (const text of [en.q, ...en.options, ...(en.note ? [en.note] : [])]) {
      expect(text).toMatch(PLAIN);
      expect(norm(text)).not.toMatch(PORTUGUESE);
    }
    // Números iguais nos dois idiomas, na mesma posição (a certa não pode trocar de lugar)
    const digits = (o) => (o.match(/\d+/g) || []).join(' ');
    expect(en.options.map(digits)).toEqual(q.options.map(digits));
  });

  test.each(all)('%s: o versículo da Berean prova a resposta', (id, q, en) => {
    const verse = verseEn(q.ref);
    expect(verse).not.toBeNull();
    const text = norm(verse.text);
    for (const piece of en.check) expect({ id, piece, found: ` ${text} `.includes(` ${norm(piece)} `) }).toEqual({ id, piece, found: true });
  });

  test.each(all)('%s: o que está entre aspas é da Berean, palavra por palavra', (id, q, en) => {
    const text = ` ${norm(verseEn(q.ref).text)} `;
    for (const [, quote] of en.q.matchAll(/"([^"]+)"/g)) {
      for (const piece of quote.split(/\(\.\.\.\)|\.\.\./).map(norm).filter(Boolean)) {
        expect({ id, piece, found: text.includes(` ${piece} `) }).toEqual({ id, piece, found: true });
      }
    }
  });

  const gaps = all.filter(([, , en]) => /^(Finish the verse|Fill in the blank):/.test(en.q));
  test('os versículos para completar são os mesmos do português', () => {
    expect(gaps.map(([id]) => id)).toEqual(QUESTIONS.filter((q) => q.q.startsWith('Complete:')).map((q) => q.id));
  });
  test.each(gaps)('%s: só a opção certa completa o versículo', (id, q, en) => {
    const text = ` ${norm(verseEn(q.ref).text)} `;
    const filled = (option) => {
      const quote = /"(.+)"/.exec(en.q)[1].replace(/^\.\.\./, '');
      return ` ${norm(quote.replace(/\.\.\./, ` ${option} `))} `;
    };
    expect(text).toContain(filled(en.options[0]));
    for (const wrong of en.options.slice(1)) expect(text).not.toContain(filled(wrong));
  });

  test.each(all.filter(([, q]) => q.kind === 'book'))('%s: o trecho só está no livro certo', (id, q, en) => {
    const books = q.options.map((name) => BOOKS.find((b) => b.name === name));
    expect(en.options).toEqual(books.map(nameOf));
    expect(books[0].id).toBe(verseEn(q.ref).book);
    for (const book of books.slice(1)) {
      for (const piece of en.check) expect({ id, book: book.id, piece, also: bookText(book).includes(norm(piece)) }).toEqual({ id, book: book.id, piece, also: false });
    }
  });

  test.each(all.filter(([, q]) => q.kind === 'ref'))('%s: a referência certa é a da prova, e as erradas não dizem o mesmo', (id, q, en) => {
    expect(en.options[0]).toBe(verseEn(q.ref).label);
    q.options.forEach((label, i) => {
      const [, name, place] = /^(.+) (\d+:\d+)$/.exec(label);
      expect(en.options[i]).toBe(`${nameOf(BOOKS.find((b) => b.name === name)).replace(/^Psalms$/, 'Psalm')} ${place}`);
    });
    for (const label of en.options.slice(1)) {
      const text = labelText(label);
      expect({ id, label, exists: text !== null }).toEqual({ id, label, exists: true });
      for (const piece of en.check) expect({ id, label, piece, also: text.includes(norm(piece)) }).toEqual({ id, label, piece, also: false });
    }
  });
});

describe('quiz em inglês: o serviço', () => {
  const ANA = { id: 'ana', churchId: null };
  const now = new Date(Date.UTC(2026, 11, 28, 15, 0, 0));
  const { rounds } = getPrismaClient();
  // Uma rodada já aberta em cada pergunta, com as opções fora de ordem
  const order = [2, 0, 3, 1];
  const open = (q) => {
    const id = `t-${q.id}`;
    if (!rounds.some((r) => r.id === id)) {
      rounds.push({ id, userId: 'ana', level: q.level, items: JSON.stringify([{ id: q.id, order }, { id: q.id, order }]), results: '[]', current: 0, correct: 0, points: 0, servedAt: now, finishedAt: null });
    }
    return id;
  };

  test('cada idioma recebe o seu texto; a ordem, a correção e a resposta são as mesmas', async () => {
    for (const q of QUESTIONS) {
      const en = EN[q.id];
      const id = open(q);
      const [viewPt, viewEn] = [await quiz.next(ANA, id, { now }), await english(() => quiz.next(ANA, id, { now }))];
      expect(viewPt).toMatchObject({ text: q.q, options: order.map((i) => q.options[i]) });
      expect(viewEn).toEqual({ ...viewPt, text: en.q, options: order.map((i) => en.options[i]) });

      const [pt, eng] = [await quiz.answer(ANA, id, 1, { now }), await english(() => quiz.answer(ANA, id, 1, { now }))];
      expect(pt).toMatchObject({ ok: true, correctChoice: 1, answer: q.options[0], note: q.note || null });
      expect(eng).toEqual({ ...pt, answer: en.options[0], note: en.note || null, verse: { ref: verseEn(q.ref).label, text: verseEn(q.ref).text } });
      expect(eng.verse.text).not.toBe(pt.verse.text);
    }
  });

  test('fora de um pedido e em português, tudo como sempre', async () => {
    const id = open(QUESTIONS[0]);
    expect(await inLang('pt', () => quiz.next(ANA, id, { now }))).toEqual(await quiz.next(ANA, id, { now }));
    const { levels } = await quiz.status(ANA, { now });
    expect(levels.map((l) => l.name)).toEqual(['Fácil', 'Intermediário', 'Médio', 'Difícil', 'Ultra difícil']);
    expect(levels[0].about).toBe('Histórias que todo mundo conhece');
  });

  test('os níveis saem com o nome e a descrição no idioma do pedido', async () => {
    const { levels } = await english(() => quiz.status(ANA, { now }));
    expect(levels.map((l) => [l.name, l.about])).toEqual(english(() => quiz.LEVELS.map((l) => [trData(l.name), trData(l.about)])));
  });

  test('pergunta sem inglês sai em português', async () => {
    const q = QUESTIONS[0];
    const kept = EN[q.id];
    delete EN[q.id];
    try {
      const view = await english(() => quiz.next(ANA, open(q), { now }));
      expect(view).toMatchObject({ text: q.q, options: order.map((i) => q.options[i]) });
    } finally {
      EN[q.id] = kept;
    }
  });
});
