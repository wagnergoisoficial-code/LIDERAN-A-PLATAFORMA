import { BIBLE_BOOKS, BibleBook, findBook, nameWithChapter } from './bible';
import { tr, type Lang } from './i18n';

// O plano de leitura do ano, como o servidor o conta (api/src/modules/bible/plan.service.js)
export type PlanKind = 'nt' | 'biblia';
export interface Place { book: string; chapter: number }
export interface Plan {
  year: number;
  // null: ainda não escolheu (ou saiu)
  kind: PlanKind | null;
  left: boolean;
  // Os capítulos lidos no ano, de qualquer livro: { MAT: [1, 2, 3] }
  read: Record<string, number[]>;
  churches: { id: string; name: string; chapters: number }[];
  readers: { total: number; people: { id: string; name: string; profileImage?: string | null }[] };
  // Só para quem escolheu um plano
  total?: number;
  count?: number;
  next?: Place | null;
  today?: { goal: number; done: number; list: (Place & { read: boolean })[] };
  week?: { goal: number; done: number; bonus: number };
}
/** A estrela que acabou de acender, na resposta de quem terminou um capítulo. */
export interface Star extends Place {
  read: number[];
  bookDone: boolean;
  week: { goal: number; done: number; bonus: number; bonusNow: number };
  todayDone: boolean;
  finished: PlanKind | null;
  next: Place | null;
}

export const booksOf = (kind: PlanKind): BibleBook[] => (kind === 'nt' ? BIBLE_BOOKS.filter(b => b.testament === 'NT') : BIBLE_BOOKS);

export const inPlan = (kind: PlanKind, book: string) => booksOf(kind).some(b => b.id === book);

// [1, 2] → "1 e 2"; [5, 6, 7] → "5 a 7"
const numbers = (list: number[]) => {
  if (list.length > 2 && list.every((n, i) => !i || n === list[i - 1] + 1)) return tr('{0} a {1}', list[0], list[list.length - 1]);
  return list.length > 1 ? `${list.slice(0, -1).join(', ')}${tr(' e ')}${list[list.length - 1]}` : String(list[0]);
};

/** A leitura de um dia, um livro por item: ["Gênesis 1 e 2", "Mateus 1"]. */
export const portion = (places: Place[], reading?: Lang): string[] => {
  const books: { book: string; chapters: number[] }[] = [];
  for (const { book, chapter } of places) {
    const same = books.find(b => b.book === book);
    if (same) same.chapters.push(chapter);
    else books.push({ book, chapters: [chapter] });
  }
  return books.map(b => `${nameWithChapter(findBook(b.book, reading)!.name)} ${numbers([...b.chapters].sort((a, c) => a - c))}`);
};

// Nomes que não cabem embaixo do desenho pequeno
const SHORT: Record<string, string> = {
  Deuteronômio: 'Deuteron.', Eclesiastes: 'Ecles.', Lamentações: 'Lament.', Colossenses: 'Coloss.', '1 Tessalonicenses': '1 Tessal.', '2 Tessalonicenses': '2 Tessal.', // idioma-ok
  Deuteronomy: 'Deuteron.', Ecclesiastes: 'Eccles.', Lamentations: 'Lament.', 'Song of Songs': 'Song', '1 Chronicles': '1 Chron.', '2 Chronicles': '2 Chron.',
  '1 Corinthians': '1 Cor.', '2 Corinthians': '2 Cor.', '1 Thessalonians': '1 Thess.', '2 Thessalonians': '2 Thess.',
};
export const shortBook = (name: string) => SHORT[name] || name;

/** Quantos capítulos faltam para o desenho do livro ficar pronto. */
export const leftInBook = (book: string, read: number[] = []) => (findBook(book)?.chapters || 0) - read.length;
