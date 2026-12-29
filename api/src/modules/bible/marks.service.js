// Bíblia pessoal: grifos e anotações. Cada pessoa só lê e altera os seus.
const { getPrismaClient } = require('../../config/database');
const { ValidationError } = require('../../shared/errors/AppError');
const { getChapter } = require('./bible-text');
const { tr } = require('../../shared/i18n');

const COLORS = ['amarelo', 'verde', 'azul', 'rosa'];
const NOTE_MAX = 2000;
const VERSES_MAX = 200;
const LIST_MAX = 1000;

const SELECT = { book: true, chapter: true, verse: true, color: true, note: true, updatedAt: true };

// Os grifos são os mesmos nas duas línguas; o versículo tem de existir na que a pessoa está a ler (lang)
const chapterOrFail = (book, chapter, lang) => {
  const found = getChapter(book, chapter, lang);
  if (!found) throw new ValidationError(tr('Livro ou capítulo inválido.'));
  return found;
};

const versesOrFail = (found, verses) => {
  const list = Array.isArray(verses) ? verses : [verses];
  const existing = new Set(found.verses.map((v) => v.verse));
  const unique = [...new Set(list.map(Number))];
  if (!unique.length || unique.length > VERSES_MAX || !unique.every((v) => existing.has(v))) {
    throw new ValidationError(tr('Versículo inválido.'));
  }
  return unique;
};

// Sem cor e sem anotação, o registo deixa de ter razão de existir
const cleanUp = (userId, book, chapter) =>
  getPrismaClient().bibleMark.deleteMany({ where: { userId, book, chapter, color: null, note: null } });

/** Grifos e anotações de um capítulo, ou de toda a Bíblia (sem livro), dos mais recentes para os mais antigos. */
const list = async (user, { book, chapter } = {}) => {
  if (book === undefined && chapter === undefined) {
    return getPrismaClient().bibleMark.findMany({
      where: { userId: user.id },
      select: SELECT,
      orderBy: { updatedAt: 'desc' },
      take: LIST_MAX,
    });
  }
  const found = chapterOrFail(book, chapter);
  return getPrismaClient().bibleMark.findMany({
    where: { userId: user.id, book: found.book.id, chapter: found.chapter },
    select: SELECT,
    orderBy: { verse: 'asc' },
  });
};

/** Grifa (ou tira o grifo, com cor vazia) de um ou mais versículos do mesmo capítulo. */
const highlight = async (user, { book, chapter, verses, color, lang }) => {
  const found = chapterOrFail(book, chapter, lang);
  const chosen = versesOrFail(found, verses);
  const value = color === null || color === '' || color === undefined ? null : String(color);
  if (value !== null && !COLORS.includes(value)) throw new ValidationError(tr('Cor inválida.'));

  const prisma = getPrismaClient();
  const key = { userId: user.id, book: found.book.id, chapter: found.chapter };
  await prisma.$transaction(
    chosen.map((verse) =>
      prisma.bibleMark.upsert({
        where: { userId_book_chapter_verse: { ...key, verse } },
        update: { color: value },
        create: { ...key, verse, color: value },
      })
    )
  );
  await cleanUp(user.id, found.book.id, found.chapter);
  return list(user, { book: found.book.id, chapter: found.chapter });
};

/** Escreve (ou apaga, com texto vazio) a anotação de um versículo. */
const annotate = async (user, { book, chapter, verse, note, lang }) => {
  const found = chapterOrFail(book, chapter, lang);
  const [chosen] = versesOrFail(found, [verse]);
  const text = typeof note === 'string' ? note.trim() : '';
  if (text.length > NOTE_MAX) throw new ValidationError(tr('A anotação pode ter até {0} caracteres.', NOTE_MAX));

  const key = { userId: user.id, book: found.book.id, chapter: found.chapter, verse: chosen };
  await getPrismaClient().bibleMark.upsert({
    where: { userId_book_chapter_verse: key },
    update: { note: text || null },
    create: { ...key, note: text || null },
  });
  await cleanUp(user.id, found.book.id, found.chapter);
  return list(user, { book: found.book.id, chapter: found.chapter });
};

module.exports = { list, highlight, annotate, COLORS, NOTE_MAX };
