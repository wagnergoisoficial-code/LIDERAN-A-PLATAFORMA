// O céu do plano de leitura: um desenho por livro, uma estrela por capítulo, e as frases da leitura do dia
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const web = (file) => fs.readFileSync(path.join(__dirname, '../../web/src', file), 'utf8');
const loadTs = (file, stubs = {}) => {
  const { outputText } = ts.transpileModule(web(file), { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React } });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', outputText)(mod, mod.exports, (name) => stubs[name] ?? require(name));
  return mod.exports;
};
const i18n = { tr: (text, ...args) => args.reduce((s, a, i) => s.replace(`{${i}}`, a), text), lang: 'pt', isLang: () => true };
const bible = loadTs('lib/bible.ts', { './i18n': i18n });
const { constellationOf, symbolOf } = loadTs('lib/constellations.ts', { './i18n': i18n });
const { portion, booksOf, leftInBook, inPlan } = loadTs('lib/plan.ts', { './i18n': i18n, './bible': bible });
const { getChapter } = require('../src/modules/bible/bible-text');

describe('os desenhos', () => {
  test.each(bible.BIBLE_BOOKS.map((b) => [b.name, b]))('%s: uma estrela por capítulo, e com o livro lido o desenho fica inteiro', (_, book) => {
    const { stars, lines } = constellationOf(book.id, book.chapters);
    expect(stars).toHaveLength(book.chapters);
    for (const [x, y] of stars) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(100); expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(100); }
    for (const { needs, d } of lines) {
      expect(d).toMatch(/^M[\d.]+ [\d.]+L/);
      for (const star of needs) expect(stars[star]).toBeDefined();
    }
    // Nenhuma estrela em cima de outra (os Salmos têm 150, e por isso ficam mais juntas)
    const min = book.chapters > 60 ? 0.8 : 1.5;
    stars.forEach((a, i) => stars.slice(i + 1).forEach((b) => expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(min)));
  });
  test('cada capítulo lido muda o desenho: toda estrela tem um traço que chega nela', () => {
    for (const book of bible.BIBLE_BOOKS) {
      const { stars, lines } = constellationOf(book.id, book.chapters);
      const touched = new Set(lines.flatMap((l) => l.needs));
      expect({ book: book.id, soltas: stars.filter((_, i) => !touched.has(i)).length }).toEqual({ book: book.id, soltas: 0 });
    }
  });
  test('todo desenho tem nome próprio e um versículo que existe', () => {
    const names = bible.BIBLE_BOOKS.map((b) => symbolOf(b.id).name);
    expect(new Set(names).size).toBe(66);
    for (const b of bible.BIBLE_BOOKS) {
      const [chapter, verse] = symbolOf(b.id).verse.split(':').map(Number);
      for (const lang of ['pt', 'en']) expect({ ref: `${b.id} ${chapter}:${verse}`, lang, found: getChapter(b.id, chapter, lang)?.verses.some((v) => v.verse === verse) }).toEqual({ ref: `${b.id} ${chapter}:${verse}`, lang, found: true });
    }
  });
});

describe('a leitura do dia', () => {
  const at = (text) => text.split(', ').map((t) => { const [book, chapter] = t.split(' '); return { book, chapter: Number(chapter) }; });
  test('junta os capítulos do mesmo livro', () => {
    expect(portion(at('MAT 13'))).toEqual(['Mateus 13']);
    expect(portion(at('GEN 1, GEN 2, MAT 1'))).toEqual(['Gênesis 1 e 2', 'Mateus 1']);
    expect(portion(at('GEN 8, GEN 9, GEN 10, MAT 4'))).toEqual(['Gênesis 8 a 10', 'Mateus 4']);
    expect(portion(at('MAL 1, MAL 3'))).toEqual(['Malaquias 1 e 3']);
  });
  test('os livros de cada plano, e quanto falta para o desenho', () => {
    expect(booksOf('nt')).toHaveLength(27);
    expect(booksOf('biblia')).toHaveLength(66);
    expect([inPlan('nt', 'GEN'), inPlan('nt', 'JHN'), inPlan('biblia', 'GEN')]).toEqual([false, true, true]);
    expect([leftInBook('MAT', [1, 2, 3]), leftInBook('JUD')]).toEqual([25, 1]);
  });
  test('o desenho pequeno, o grande e o fim do capítulo não prometem nem cobram nada', () => {
    const text = web('components/ReadingPlan.tsx');
    for (const word of [/atrasad/i, /perd(eu|er)/i, /não leu/i, /faltou/i, /últim[oa] chance/i]) expect(text.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')).not.toMatch(word);
  });
});
