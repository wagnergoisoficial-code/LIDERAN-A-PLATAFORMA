// Duelo de igrejas em inglês: o mesmo banco item a item, versículos só da Berean Bible, dois idiomas no mesmo
// duelo corrigidos certo e nenhuma frase portuguesa solta no jogo.
jest.mock('../src/config/database', () => require('./helpers/duel-db'));

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ts = require('typescript');
const { db, reset } = require('./helpers/duel-db');
const duel = require('../src/modules/games/duel.service');
const PT = require('../src/modules/games/duel-questions');
const EN = require('../src/modules/games/duel-questions.en');
const { inLang } = require('../src/shared/i18n');
const { BOOKS, ENGLISH_NAMES } = require('../src/modules/bible/books');
const { inspect, readsAsPortuguese } = require('../scripts/idiomas');

const PUBLIC = path.join(__dirname, '..', '..', 'public');
const GAME = path.join(PUBLIC, 'jogos', 'duelo');
const LEVELS = Object.keys(PT);
const pairs = LEVELS.flatMap((lv) => PT[lv].map((pt, i) => ({ lv: Number(lv), pt, en: EN[lv][i] })));
const bare = (word) => word.replace(/[.,;:!?()]/g, '');
const textsOf = (q) => [q.q, q.v, q.c, q.f, q.w, q.ref, ...(q.o || []), ...(q.k || [])].filter(Boolean);

/* ─── Bíblia ─── */
const bible = (book) => JSON.parse(fs.readFileSync(path.join(PUBLIC, 'bible-data', 'bsb', `${book}.json`), 'utf8'));
/** "Psalm 23:4; John 3:16-17, 4:1" → [{ book, at: '23:4' }…] (o livro pelo número, nos dois idiomas) */
const placesOf = (ref, names) => ref.split('; ').flatMap((part) => {
  const [, name, places] = /^(.+?) (\d+:.+)$/.exec(part);
  return places.split(', ').map((at) => ({ book: names.indexOf(name) + 1, at }));
});
const PT_NAMES = BOOKS.map((b) => b.name);
const EN_NAMES = ENGLISH_NAMES.map((name) => (name === 'Psalms' ? 'Psalm' : name)); // "Psalm 23", com capítulo
const verses = (ref) => placesOf(ref, EN_NAMES).map(({ book, at }) => {
  const [, chapter, from, to] = /^(\d+):(\d+)(?:-(\d+))?$/.exec(at);
  return bible(book)[chapter - 1].slice(from - 1, Number(to || from)).join(' ');
}).join(' ');

describe('banco em inglês', () => {
  test('os mesmos níveis e itens, na mesma ordem, com os mesmos campos e o mesmo número de opções e pistas', () => {
    expect(Object.keys(EN)).toEqual(LEVELS);
    for (const lv of LEVELS) expect(EN[lv].map((q) => q.id)).toEqual(PT[lv].map((q) => q.id));
    for (const { pt, en } of pairs) {
      expect(Object.keys(en)).toEqual(Object.keys(pt));
      for (const list of ['o', 'k']) if (pt[list]) expect(en[list]).toHaveLength(pt[list].length);
      if (en.o) expect(new Set(en.o).size).toBe(en.o.length);
      expect(textsOf(en).every((text) => typeof text === 'string' && text.trim() === text && text)).toBe(true);
    }
  });

  test('certo ou errado: a mesma verdade nas duas línguas', () => {
    for (const { lv, pt, en } of pairs) {
      if (lv === 1) expect([en.id, en.o]).toEqual([pt.id, pt.o[0] === 'Certo' ? ['True', 'False'] : ['False', 'True']]);
    }
  });

  test('números iguais: opções numéricas e os mesmos versículos de referência', () => {
    for (const { lv, pt, en } of pairs) {
      const places = placesOf(en.ref, EN_NAMES);
      expect([en.id, places]).toEqual([en.id, placesOf(pt.ref, PT_NAMES)]);
      expect(places.every((p) => p.book > 0)).toBe(true);
      if (lv === 9) pt.o.forEach((option, i) => { if (/^\d+$/.test(option)) expect(en.o[i]).toBe(option); });
    }
  });

  test('os livros do monte 7 são os mesmos, com o nome da Berean', () => {
    for (const { lv, pt, en } of pairs) {
      if (lv === 7) expect(en.o.map((name) => ENGLISH_NAMES.indexOf(name))).toEqual(pt.o.map((name) => PT_NAMES.indexOf(name)));
    }
  });

  test('citações: palavra por palavra na Berean Bible, no versículo da referência', () => {
    for (const { lv, en } of pairs) {
      if (![3, 4, 7, 8].includes(lv)) continue;
      const quote = lv === 8 ? en.v : lv === 4 ? en.q.replace('___', en.o[0]) : en.q;
      expect([en.id, verses(en.ref).includes(quote) ? quote : `não está em ${en.ref}`]).toEqual([en.id, quote]);
    }
    // Trechos entre aspas nas explicações: do mesmo versículo ou, nestes itens, de outro
    const elsewhere = { '3-09': 'Genesis 40:14', '8-14': '2 Corinthians 1:3', '8-15': 'Psalm 62:2' };
    for (const { en } of pairs) {
      const quote = /“([^”]+?)[,.]?”/.exec(en.w)?.[1];
      if (!quote) continue;
      expect([en.id, verses(elsewhere[en.id] || en.ref).toLowerCase().includes(quote.toLowerCase())]).toEqual([en.id, true]);
    }
  });

  test('complete o versículo e que livro é: as opções erradas são mesmo erradas', () => {
    for (const { lv, en } of pairs) {
      if (lv === 4) {
        expect(en.q.split('___')).toHaveLength(2);
        en.o.slice(1).forEach((wrong) => expect([en.id, wrong, verses(en.ref).includes(en.q.replace('___', wrong))]).toEqual([en.id, wrong, false]));
      }
      if (lv === 7) {
        const right = ENGLISH_NAMES.indexOf(en.o[0]) + 1;
        expect([en.id, right]).toEqual([en.id, placesOf(en.ref, EN_NAMES)[0].book]);
        for (const wrong of en.o.slice(1)) expect([en.id, wrong, bible(ENGLISH_NAMES.indexOf(wrong) + 1).flat().join(' ').includes(en.q)]).toEqual([en.id, wrong, false]);
      }
    }
  });

  test('palavra trocada: a certa aparece uma vez só, e a falsa não está no trecho', () => {
    for (const { lv, en } of pairs) {
      if (lv !== 8) continue;
      const words = en.v.split(' ').map(bare);
      expect([en.id, words.filter((w) => w === en.c).length]).toEqual([en.id, 1]);
      expect(words.map((w) => w.toLowerCase())).not.toContain(en.f.toLowerCase());
    }
  });

  test('nenhum texto português no inglês', () => {
    for (const { en } of pairs) {
      for (const text of textsOf(en)) {
        // Palavras portuguesas que não existem em inglês ("do", "as" e "no" existem)
        const portuguese = /[ãõáéíóúâêôàçº]/i.test(text) || /\b(de|da|dos|das|para|com|não|uma|que|foi|em|ele|ela|quem|qual|disse|livro)\b/i.test(text);
        expect([en.id, text, portuguese]).toEqual([en.id, text, false]);
      }
    }
  });

  test('a cópia para o mesmo celular está em dia e só vale para quem usa inglês', () => {
    const { execFileSync } = require('child_process');
    const out = String(execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'duelo-perguntas.js'), '--check']));
    expect(out).toContain('perguntas.en.js está atualizado');
    for (const [saved, lang, bank] of [['en', 'en', EN], ['pt', 'pt', PT], [null, 'pt', PT], ['fr', 'pt', PT]]) {
      const page = open(saved);
      expect([page.IDIOMA, page.PERGUNTAS]).toEqual([lang, bank]);
    }
  });
});

/** Carrega, como a página, os ficheiros do idioma e das perguntas. */
function open(saved) {
  const page = { TextDecoder, atob, Uint8Array, localStorage: { getItem: (key) => (key === 'fourux:idioma' ? saved : null) }, document: { documentElement: {}, querySelector: () => null } };
  page.window = page;
  vm.createContext(page);
  for (const name of ['en.js', 'idioma.js', 'perguntas.js', 'perguntas.en.js']) vm.runInContext(fs.readFileSync(path.join(GAME, name), 'utf8'), page);
  // Do outro contexto para este, para o toEqual comparar
  return { ...page, PERGUNTAS: JSON.parse(JSON.stringify(page.PERGUNTAS)), EN_DUELO: { ...page.EN_DUELO } };
}

describe('um duelo com dois idiomas', () => {
  const T0 = Date.UTC(2026, 11, 27, 15, 0, 0);
  let clock = 0;
  const at = () => ({ now: new Date(T0 + clock) });
  const user = (id) => db.users.find((u) => u.id === id);
  const LANG = { ana: 'pt', bia: 'en' };
  const as = (who, fn) => (LANG[who] === null ? fn() : inLang(LANG[who], fn));
  const see = (who, id) => as(who, () => duel.state(user(who), id, at()));
  const say = (who, id, index, choice) => as(who, () => duel.answer(user(who), id, { index, choice }, at()));
  const until = async (who, id, phase) => {
    for (let n = 0; n < 60; n += 1) {
      const v = await see(who, id);
      if (v.phase === phase) return v;
      clock += v.left + 1;
    }
    throw new Error(`nunca chegou em ${phase}`);
  };
  beforeEach(() => { reset(); clock += 24 * 3600 * 1000; });

  const start = async (level) => {
    const { id } = await as('ana', () => duel.create(user('ana'), { rivalId: 'wat', level }, at()));
    await as('bia', () => duel.join(user('bia'), id, at()));
    await as('ana', () => duel.start(user('ana'), id, at()));
    return id;
  };
  // A resposta certa lida como uma pessoa a lê: na pergunta que apareceu no celular dela
  const rightFor = (bank, item, question) => {
    const q = bank[item.lv].find((x) => x.id === item.id);
    if (item.lv === 8) return question.words.findIndex((w) => bare(w) === q.f);
    if (item.lv === 5) return q.o.map((fact) => question.options.indexOf(fact));
    return question.options.indexOf(q.o[0]);
  };
  const play = async (level, total) => {
    const id = await start(level);
    const items = JSON.parse(db.duels.find((d) => d.id === id).items);
    for (let i = 0; i < total; i += 1) {
      if (i) await until('ana', id, 'monte');
      const [pt, en] = [await until('ana', id, 'pergunta'), await until('bia', id, 'pergunta')];
      const q = { pt: PT[items[i].lv].find((x) => x.id === items[i].id), en: EN[items[i].lv].find((x) => x.id === items[i].id) };
      if (q.pt.q) { expect(pt.question.text).toBe(q.pt.q); expect(en.question.text).toBe(q.en.q); }
      if (items[i].lv === 1) { expect(pt.question.options).toEqual(['Certo', 'Errado']); expect(en.question.options).toEqual(['True', 'False']); }
      // As mesmas opções nos mesmos lugares, cada um na sua língua
      if (q.pt.o) expect(pt.question.options.map((o) => q.pt.o.indexOf(o))).toEqual(en.question.options.map((o) => q.en.o.indexOf(o)));
      const [ptRight, enRight] = [rightFor(PT, items[i], pt.question), rightFor(EN, items[i], en.question)];
      await say('ana', id, i, ptRight);
      const after = await say('bia', id, i, enRight);
      expect([items[i].id, after.phase, after.mine.ok]).toEqual([items[i].id, 'resposta', true]);
      const other = await see('ana', id);
      expect([items[i].id, other.mine.ok, other.reveal.why, other.reveal.right]).toEqual([items[i].id, true, q.pt.w, ptRight]);
      expect([after.reveal.why, after.reveal.ref, after.reveal.right]).toEqual([q.en.w, q.en.ref, enRight]);
      expect(after.reveal.answer).toEqual(q.en.o ? (items[i].lv === 5 ? q.en.o : q.en.o[0]) : q.en.c);
    }
    return id;
  };

  test('a subida inteira: quem lê a pergunta na sua língua e acerta, ganha', async () => {
    const id = await play(0, 10);
    const [ana, bia] = [await until('ana', id, 'fim'), await see('bia', id)];
    expect(ana.result.mine.right).toBe(10);
    expect(bia.result.mine.right).toBe(10);
  });

  test.each([1, 5, 8, 10])('monte %i inteiro', async (level) => { for (let n = 0; n < 3; n += 1) { await play(level, 7); clock += 3600 * 1000; } });

  test('palavra trocada: todos os itens, e a posição da outra língua não conta como certa', async () => {
    for (const { lv, pt, en } of pairs) {
      if (lv !== 8) continue;
      const [a, b] = [duel.rightOf({ lv, id: pt.id }), inLang('en', () => duel.rightOf({ lv, id: pt.id }))];
      expect(bare(pt.v.split(' ')[a])).toBe(pt.c);
      expect(bare(en.v.split(' ')[b])).toBe(en.c);
    }
    const id = await start(8);
    const [item] = JSON.parse(db.duels.find((d) => d.id === id).items);
    const v = await until('bia', id, 'pergunta');
    const right = rightFor(EN, item, v.question);
    const inPortuguese = duel.rightOf(item);
    const wrong = inPortuguese !== right ? inPortuguese : right + 1;
    await say('bia', id, 0, wrong);
    const seen = await until('bia', id, 'resposta');
    expect(seen.mine).toMatchObject({ choice: wrong, ok: false });
  });

  test('sem idioma no pedido, tudo em português, como sempre', async () => {
    LANG.bia = null;
    try {
      const id = await start(1);
      const v = await until('bia', id, 'pergunta');
      expect(v).toEqual({ ...(await inLang('pt', () => duel.state(user('bia'), id, at()))) });
      expect(v.question.options).toEqual(['Certo', 'Errado']);
      expect(v.monte.kind).toBe('Certo ou errado?');
    } finally { LANG.bia = 'en'; }
  });
});

describe('as telas do jogo', () => {
  const SOURCES = fs.readdirSync(GAME).filter((name) => name.endsWith('.js') && !/^(en|perguntas(\.en)?)\.js$/.test(name));
  const read = (name) => fs.readFileSync(path.join(GAME, name), 'utf8');
  const keys = new Set();
  const problems = [];
  for (const name of SOURCES) {
    const found = inspect(path.join(GAME, name), read(name));
    found.keys.forEach((_, key) => keys.add(key));
    problems.push(...found.loose.filter((item) => item.includes('precisa da frase')));
  }

  test('cada tr() leva a frase escrita ali mesmo, tem inglês com os mesmos {n}, e o en.js não guarda sobras', () => {
    const { EN_DUELO } = open('en');
    const slots = (text) => (text.match(/\{\d+\}/g) || []).sort();
    expect(problems).toEqual([]);
    expect(keys.size).toBeGreaterThan(150);
    expect([...keys].filter((key) => !EN_DUELO[key])).toEqual([]);
    expect(Object.keys(EN_DUELO).filter((key) => !keys.has(key))).toEqual([]);
    for (const key of keys) {
      expect([key, slots(EN_DUELO[key])]).toEqual([key, slots(key)]);
      expect([key, readsAsPortuguese(EN_DUELO[key].replace(/\b(do|no|as)\b/gi, ''))]).toEqual([key, false]);
      expect(EN_DUELO[key]).not.toMatch(/—|##/);
    }
  });

  // Nas telas (HTML em texto), o que sobra fora das etiquetas é o que a pessoa lê: tudo tem de passar por tr()
  test('nenhuma palavra solta nas telas', () => {
    const loose = [];
    const SLOT = '\u0001';
    const letters = /[A-Za-zÀ-ÿ]{2,}/;
    for (const name of SOURCES) {
      const sf = ts.createSourceFile(name, read(name), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
      const check = (node, text) => {
        const where = `${name}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}`;
        if (/<\/?[a-z]/i.test(text)) {
          const shown = text.replace(/<[^>]*>/g, ' ').replace(/^[^<]*>|<[^>]*$/g, ' ');
          if (letters.test(shown)) loose.push(`${where}: ${shown.trim().slice(0, 80)}`);
          for (const [, value] of text.matchAll(/(?:aria-label|title|placeholder|alt)="([^"]*)"/g)) if (letters.test(value)) loose.push(`${where}: ${value}`);
        } else if (readsAsPortuguese(text.split(SLOT).join(' '))) loose.push(`${where}: ${text.slice(0, 80)}`);
      };
      const visit = (node) => {
        if (ts.isCallExpression(node) && node.expression.getText(sf) === 'tr') { node.arguments.slice(1).forEach(visit); return; }
        if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) check(node, node.text);
        else if (ts.isTemplateExpression(node)) check(node, node.head.text + node.templateSpans.map((s) => SLOT + s.literal.text).join(''));
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }
    expect(loose).toEqual([]);
  });

  test('os pedidos à API dizem o idioma, e a página carrega o idioma antes de tudo', () => {
    for (const name of SOURCES) for (const [call] of read(name).matchAll(/\bfetch\([\s\S]{0,400}/g)) expect(call).toContain("'X-Idioma': IDIOMA");
    const page = read('index.html');
    expect([...page.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]).slice(0, 4)).toEqual(['en.js', 'idioma.js', 'perguntas.js', 'perguntas.en.js']);
  });
});
