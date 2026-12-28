// Texto da Bíblia Livre no servidor: os mesmos ficheiros que o site entrega (public/bible-data/livre/<n.º>.json)
const fs = require('fs');
const path = require('path');
const { findBook } = require('./books');
const { tr } = require('../../shared/i18n');

const SOURCE = path.join(__dirname, '..', '..', '..', '..', 'public', 'bible-data', 'livre');
const cache = new Map();

const readBook = (book) => {
  if (!cache.has(book.id)) {
    cache.set(book.id, JSON.parse(fs.readFileSync(path.join(SOURCE, tr('{0}.json', book.number)), 'utf8')));
  }
  return cache.get(book.id);
};

/** Versículos de um capítulo ([{ verse, text }]) ou null se o livro ou o capítulo não existirem. */
const getChapter = (bookId, chapter) => {
  const book = findBook(bookId);
  const number = Number(chapter);
  if (!book || !Number.isInteger(number) || number < 1 || number > book.chapters) return null;
  const texts = readBook(book)[number - 1];
  if (!texts) return null;
  return { book, chapter: number, verses: texts.flatMap((text, i) => (text ? [{ verse: i + 1, text }] : [])) };
};

module.exports = { getChapter };
