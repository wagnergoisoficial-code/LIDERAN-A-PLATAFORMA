// Quiz da Bíblia: confere cada pergunta do banco no texto da Bíblia Livre que a Fourux usa.
// Se alguém escrever uma referência errada, um nome com outra grafia ou uma opção repetida, o teste falha.
const { QUESTIONS } = require('../src/modules/games/quiz-questions');
const { verseOf, LEVELS } = require('../src/modules/games/quiz.service');
const { BOOKS } = require('../src/modules/bible/books');
const { getChapter } = require('../src/modules/bible/bible-text');

const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const bookByName = (name) => BOOKS.find((b) => b.name === name);
const bookText = (book) => {
  const parts = [];
  for (let c = 1; c <= book.chapters; c += 1) parts.push(...(getChapter(book.id, c)?.verses || []).map((v) => v.text));
  return norm(parts.join(' '));
};
// "2 Timóteo 3:16" → texto do versículo (ou null)
const labelText = (label) => {
  const m = /^(.+) (\d+):(\d+)$/.exec(label);
  const book = m && bookByName(m[1]);
  if (!book) return null;
  const v = getChapter(book.id, Number(m[2]))?.verses.find((x) => x.verse === Number(m[3]));
  return v ? norm(v.text) : null;
};

describe('banco de perguntas do quiz', () => {
  test('cada nível tem pelo menos 40 perguntas', () => {
    for (const { level } of LEVELS) expect(QUESTIONS.filter((q) => q.level === level).length).toBeGreaterThanOrEqual(40);
  });

  test('ids e enunciados não se repetem', () => {
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(QUESTIONS.length);
    expect(new Set(QUESTIONS.map((q) => norm(q.q))).size).toBe(QUESTIONS.length);
  });

  test.each(QUESTIONS.map((q) => [q.id, q]))('%s: formato certo', (id, q) => {
    expect(q.level).toBeGreaterThanOrEqual(1);
    expect(q.level).toBeLessThanOrEqual(5);
    expect(q.options).toHaveLength(4);
    expect(new Set(q.options.map(norm)).size).toBe(4);
    expect(q.answer).toBe(0);
    expect(q.q.length).toBeLessThanOrEqual(140);
    q.options.forEach((o) => expect(o.length).toBeLessThanOrEqual(60));
    expect(q.check.length).toBeGreaterThan(0);
  });

  test.each(QUESTIONS.map((q) => [q.id, q]))('%s: o versículo existe e prova a resposta', (id, q) => {
    const verse = verseOf(q.ref);
    expect(verse).not.toBeNull();
    const text = norm(verse.text);
    for (const piece of q.check) expect({ id, piece, found: text.includes(norm(piece)) }).toEqual({ id, piece, found: true });
  });

  const books = QUESTIONS.filter((q) => q.kind === 'book');
  test.each(books.map((q) => [q.id, q]))('%s: o trecho só está no livro certo', (id, q) => {
    const right = bookByName(q.options[0]);
    expect(right?.id).toBe(verseOf(q.ref).book);
    for (const name of q.options.slice(1)) {
      const book = bookByName(name);
      expect({ id, name, exists: !!book }).toEqual({ id, name, exists: true });
      for (const piece of q.check) expect({ id, name, piece, also: bookText(book).includes(norm(piece)) }).toEqual({ id, name, piece, also: false });
    }
  });

  const refs = QUESTIONS.filter((q) => q.kind === 'ref');
  test.each(refs.map((q) => [q.id, q]))('%s: a referência certa é a da prova, e as erradas não dizem o mesmo', (id, q) => {
    expect(q.options[0]).toBe(verseOf(q.ref).label);
    for (const label of q.options.slice(1)) {
      const text = labelText(label);
      expect({ id, label, exists: text !== null }).toEqual({ id, label, exists: true });
      for (const piece of q.check) expect({ id, label, piece, also: text.includes(norm(piece)) }).toEqual({ id, label, piece, also: false });
    }
  });
});
