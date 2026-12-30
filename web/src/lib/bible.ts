import { tr, lang, isLang, Lang } from './i18n';
// Em português, a Bíblia Livre (licença Creative Commons Atribuição 3.0 Brasil). Em inglês, a Berean Bible (BSB),
// em domínio público desde 30/04/2023 (berean.bible/licensing.htm). O texto vai com a app,
// um ficheiro por livro em public/bible-data/<livre|bsb>/<n.º do livro>.json com [[versículos do cap. 1], ...]
// (null = versículo que a tradução não numera): assim a leitura não depende de serviços de fora.
export interface BibleVersion { name: string; site: string; license: string; licenseSite: string }
const SOURCES: Record<Lang, string> = { pt: '/bible-data/livre', en: '/bible-data/bsb' };
export const VERSIONS: Record<Lang, BibleVersion> = {
  pt: { name: 'Bíblia Livre', site: 'https://sites.google.com/site/biblialivre', license: tr('licença {0}', 'CC BY 3.0 BR'), licenseSite: 'https://creativecommons.org/licenses/by/3.0/br/' }, // idioma-ok
  en: { name: 'Berean Bible (BSB)', site: 'https://berean.bible', license: tr('domínio público'), licenseSite: 'https://berean.bible/licensing.htm' },
};

// A língua da leitura escolhe-se na própria aba Bíblia e fica neste aparelho. Enquanto a pessoa não escolher,
// é a da plataforma. As funções abaixo recebem-na no fim; sem ela, usam a da plataforma.
const READING_KEY = 'fourux:biblia:idioma';
export const loadReadingLang = (): Lang => {
  try {
    const saved = localStorage.getItem(READING_KEY);
    if (isLang(saved)) return saved;
  } catch { /* sem armazenamento */ }
  return lang;
};
export const saveReadingLang = (value: Lang) => {
  try { localStorage.setItem(READING_KEY, value); } catch { /* sem armazenamento */ }
};

export interface BibleBook { id: string; name: string; chapters: number; testament: 'AT' | 'NT' }
export interface Verse { verse: number; text: string }

const BOOKS: [string, string, number][] = [
  ['GEN', 'Gênesis', 50], ['EXO', 'Êxodo', 40], ['LEV', 'Levítico', 27], ['NUM', 'Números', 36], ['DEU', 'Deuteronômio', 34], // idioma-ok
  ['JOS', 'Josué', 24], ['JDG', 'Juízes', 21], ['RUT', 'Rute', 4], ['1SA', '1 Samuel', 31], ['2SA', '2 Samuel', 24], // idioma-ok
  ['1KI', '1 Reis', 22], ['2KI', '2 Reis', 25], ['1CH', '1 Crônicas', 29], ['2CH', '2 Crônicas', 36], ['EZR', 'Esdras', 10], // idioma-ok
  ['NEH', 'Neemias', 13], ['EST', 'Ester', 10], ['JOB', 'Jó', 42], ['PSA', 'Salmos', 150], ['PRO', 'Provérbios', 31], // idioma-ok
  ['ECC', 'Eclesiastes', 12], ['SNG', 'Cânticos', 8], ['ISA', 'Isaías', 66], ['JER', 'Jeremias', 52], ['LAM', 'Lamentações', 5], // idioma-ok
  ['EZK', 'Ezequiel', 48], ['DAN', 'Daniel', 12], ['HOS', 'Oseias', 14], ['JOL', 'Joel', 3], ['AMO', 'Amós', 9], // idioma-ok
  ['OBA', 'Obadias', 1], ['JON', 'Jonas', 4], ['MIC', 'Miqueias', 7], ['NAM', 'Naum', 3], ['HAB', 'Habacuque', 3], // idioma-ok
  ['ZEP', 'Sofonias', 3], ['HAG', 'Ageu', 2], ['ZEC', 'Zacarias', 14], ['MAL', 'Malaquias', 4], // idioma-ok
  ['MAT', 'Mateus', 28], ['MRK', 'Marcos', 16], ['LUK', 'Lucas', 24], ['JHN', 'João', 21], ['ACT', 'Atos', 28], // idioma-ok
  ['ROM', 'Romanos', 16], ['1CO', '1 Coríntios', 16], ['2CO', '2 Coríntios', 13], ['GAL', 'Gálatas', 6], ['EPH', 'Efésios', 6], // idioma-ok
  ['PHP', 'Filipenses', 4], ['COL', 'Colossenses', 4], ['1TH', '1 Tessalonicenses', 5], ['2TH', '2 Tessalonicenses', 3], // idioma-ok
  ['1TI', '1 Timóteo', 6], ['2TI', '2 Timóteo', 4], ['TIT', 'Tito', 3], ['PHM', 'Filemom', 1], ['HEB', 'Hebreus', 13], // idioma-ok
  ['JAS', 'Tiago', 5], ['1PE', '1 Pedro', 5], ['2PE', '2 Pedro', 3], ['1JN', '1 João', 5], ['2JN', '2 João', 1], // idioma-ok
  ['3JN', '3 João', 1], ['JUD', 'Judas', 1], ['REV', 'Apocalipse', 22], // idioma-ok
];

// Os mesmos livros, na mesma ordem, como a Berean Bible os escreve
const ENGLISH_NAMES = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel',
  '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra', 'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs',
  'Ecclesiastes', 'Song of Songs', 'Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel',
  'Amos', 'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi', 'Matthew',
  'Mark', 'Luke', 'John', 'Acts', 'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians',
  'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus', 'Philemon',
  'Hebrews', 'James', '1 Peter', '2 Peter', '1 John', '2 John', '3 John', 'Jude', 'Revelation',
];

const booksIn = (reading: Lang): BibleBook[] =>
  BOOKS.map(([id, name, chapters], i) => ({ id, name: reading === 'en' ? ENGLISH_NAMES[i] : name, chapters, testament: i < 39 ? 'AT' : 'NT' }));
export const BOOKS_BY_LANG: Record<Lang, BibleBook[]> = { pt: booksIn('pt'), en: booksIn('en') };
export const BIBLE_BOOKS = BOOKS_BY_LANG[lang];
export const findBook = (id?: string, reading: Lang = lang) => BOOKS_BY_LANG[reading].find(b => b.id === id?.toUpperCase());

const books = new Map<string, Promise<(string | null)[][]>>();

// Um livro de cada vez; fica em memória (e na cache do navegador) para os capítulos seguintes
const loadBook = (book: string, reading: Lang) => {
  const file = `${SOURCES[reading]}/${BIBLE_BOOKS.findIndex(b => b.id === book) + 1}.json`;
  if (!books.has(file)) {
    books.set(file, fetch(file)
      .then(res => { if (!res.ok) throw new Error(tr('Não foi possível abrir este livro.')); return res.json(); })
      .catch(err => { books.delete(file); throw err; }));
  }
  return books.get(file)!;
};

export const loadChapter = async (book: string, chapter: number, reading: Lang = lang): Promise<Verse[]> => {
  const texts: (string | null)[] | undefined = (await loadBook(book, reading))[chapter - 1];
  if (!texts) throw new Error(tr('Capítulo não encontrado.'));
  return texts.flatMap((text, i) => (text ? [{ verse: i + 1, text }] : []));
};

// Onde a pessoa parou de ler
const LAST_KEY = 'lidera:biblia:onde';
export const lastPlace = (): { book: string; chapter: number } => {
  try {
    const saved = JSON.parse(localStorage.getItem(LAST_KEY) || 'null');
    if (saved && findBook(saved.book)) return saved;
  } catch { /* começa no início */ }
  return { book: 'JHN', chapter: 1 };
};
export const savePlace = (book: string, chapter: number) => {
  try { localStorage.setItem(LAST_KEY, JSON.stringify({ book, chapter })); } catch { /* sem armazenamento */ }
};
/** Leu (ou ouviu) o capítulo até ao fim: "Continue de onde parou" passa a oferecer o seguinte. */
export const finishPlace = (book: string, chapter: number) => {
  try {
    const saved = JSON.parse(localStorage.getItem(LAST_KEY) || 'null');
    if (saved?.book === book && saved.chapter === chapter) localStorage.setItem(LAST_KEY, JSON.stringify({ book, chapter, done: true }));
  } catch { /* sem armazenamento */ }
};
/** O capítulo em andamento neste aparelho; null para quem ainda não abriu a Bíblia aqui (ou acabou o Apocalipse). */
export const placeToContinue = (): { book: string; chapter: number } | null => {
  try {
    const saved = JSON.parse(localStorage.getItem(LAST_KEY) || 'null');
    const i = BIBLE_BOOKS.findIndex(b => b.id === saved?.book);
    const chapter = Number(saved?.chapter);
    if (i < 0 || !(chapter >= 1 && chapter <= BIBLE_BOOKS[i].chapters)) return null;
    if (!saved.done) return { book: BIBLE_BOOKS[i].id, chapter };
    if (chapter < BIBLE_BOOKS[i].chapters) return { book: BIBLE_BOOKS[i].id, chapter: chapter + 1 };
    return i + 1 < BIBLE_BOOKS.length ? { book: BIBLE_BOOKS[i + 1].id, chapter: 1 } : null;
  } catch { return null; }
};

/** Em inglês, um capítulo dos Salmos diz-se "Psalm 23" (o livro continua "Psalms"). */
export const nameWithChapter = (bookName: string) => bookName.replace(/^Psalms$/, 'Psalm');

/** "João 3:16" ou "João 3:16-18" ou "João 3:16, 18" a partir dos versículos escolhidos. */
export const reference = (bookName: string, chapter: number, verses: number[]) => {
  const sorted = [...verses].sort((a, b) => a - b);
  const contiguous = sorted.every((v, i) => i === 0 || v === sorted[i - 1] + 1);
  const range = sorted.length === 1 ? `${sorted[0]}` : contiguous ? `${sorted[0]}-${sorted[sorted.length - 1]}` : sorted.join(', ');
  return `${nameWithChapter(bookName)} ${chapter}:${range}`;
};

// Grupos de livros, com uma cor cada, para escolher o livro pelo assunto e não por uma lista comprida
export interface BibleCategory { id: string; name: string; color: string; testament: 'AT' | 'NT'; books: string[] }
const range = (from: string, to: string) => {
  const ids = BIBLE_BOOKS.map(b => b.id);
  return ids.slice(ids.indexOf(from), ids.indexOf(to) + 1);
};
export const BIBLE_CATEGORIES: BibleCategory[] = [
  { id: 'lei', name: tr('Lei'), color: '#c2410c', testament: 'AT', books: range('GEN', 'DEU') },
  { id: 'historia', name: tr('Históricos'), color: '#b45309', testament: 'AT', books: range('JOS', 'EST') },
  { id: 'poesia', name: tr('Poéticos'), color: '#be185d', testament: 'AT', books: range('JOB', 'SNG') },
  { id: 'profetas-maiores', name: tr('Profetas maiores'), color: '#7c3aed', testament: 'AT', books: range('ISA', 'DAN') },
  { id: 'profetas-menores', name: tr('Profetas menores'), color: '#4f46e5', testament: 'AT', books: range('HOS', 'MAL') },
  { id: 'evangelhos', name: tr('Evangelhos e Atos'), color: '#0369a1', testament: 'NT', books: range('MAT', 'ACT') },
  { id: 'paulo', name: tr('Cartas de Paulo'), color: '#0f766e', testament: 'NT', books: range('ROM', 'PHM') },
  { id: 'cartas', name: tr('Cartas gerais'), color: '#15803d', testament: 'NT', books: range('HEB', 'JUD') },
  { id: 'profecia', name: tr('Profecia'), color: '#a21caf', testament: 'NT', books: ['REV'] },
];
export const categoryOf = (bookId: string) => BIBLE_CATEGORIES.find(c => c.books.includes(bookId))!;

// Cores do grifo (os nomes são os que a API guarda)
export const HIGHLIGHTS = [
  { id: 'amarelo', label: tr('Amarelo') },
  { id: 'verde', label: tr('Verde') },
  { id: 'azul', label: tr('Azul') },
  { id: 'rosa', label: tr('Rosa') },
] as const;
export type HighlightColor = typeof HIGHLIGHTS[number]['id'];

export interface BibleMark { book: string; chapter: number; verse: number; color: HighlightColor | null; note: string | null; updatedAt: string }

// Tamanho da letra da leitura, guardado no aparelho
const SIZE_KEY = 'lidera:biblia:letra';
export const TEXT_SIZES = [16, 18, 20, 22, 24, 27];
export const loadTextSize = () => {
  try {
    const saved = Number(localStorage.getItem(SIZE_KEY));
    if (TEXT_SIZES.includes(saved)) return saved;
  } catch { /* sem armazenamento */ }
  return 20;
};
export const saveTextSize = (size: number) => {
  try { localStorage.setItem(SIZE_KEY, String(size)); } catch { /* sem armazenamento */ }
};
