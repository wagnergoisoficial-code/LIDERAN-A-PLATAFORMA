// Texto da Bíblia no servidor: os mesmos ficheiros que o site entrega (public/bible-data/<livre|bsb>/<n.º>.json).
// Em português, a Bíblia Livre; em inglês, a Berean Bible (BSB, domínio público).
const fs = require('fs');
const path = require('path');
const { findBook, bookName } = require('./books');
const { currentLang } = require('../../shared/i18n');

const SOURCES = path.join(__dirname, '..', '..', '..', '..', 'public', 'bible-data');
const FOLDERS = { pt: 'livre', en: 'bsb' };
const cache = new Map();

const readBook = (book) => {
  const file = path.join(FOLDERS[currentLang()], `${book.number}.json`);
  if (!cache.has(file)) cache.set(file, JSON.parse(fs.readFileSync(path.join(SOURCES, file), 'utf8')));
  return cache.get(file);
};

/** Versículos de um capítulo ([{ verse, text }]) no idioma do pedido, ou null se o livro ou o capítulo não existirem. */
const getChapter = (bookId, chapter) => {
  const book = findBook(bookId);
  const number = Number(chapter);
  if (!book || !Number.isInteger(number) || number < 1 || number > book.chapters) return null;
  const texts = readBook(book)[number - 1];
  if (!texts) return null;
  return {
    // Em inglês, um capítulo dos Salmos diz-se "Psalm 23"
    book: { ...book, name: bookName(book).replace(/^Psalms$/, 'Psalm') },
    chapter: number,
    verses: texts.flatMap((text, i) => (text ? [{ verse: i + 1, text }] : [])),
  };
};

module.exports = { getChapter };
