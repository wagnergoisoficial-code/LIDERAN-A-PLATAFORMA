// O topo do feed: conteúdo primeiro, cartões no meio dele, barra do "Meu dia" e "Continue de onde parou"
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const web = (file) => fs.readFileSync(path.join(__dirname, '../../web/src', file), 'utf8');
const loadTs = (file, stubs = {}) => {
  const { outputText } = ts.transpileModule(web(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 } });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', outputText)(mod, mod.exports, (name) => stubs[name] ?? require(name));
  return mod.exports;
};

describe('cartões no meio das publicações', () => {
  const { weave } = loadTs('lib/feedSlots.ts');
  const slots = [{ after: 1, card: 'placar' }, { after: 2, card: 'desafio' }, { after: 4, card: 'chama' }];
  const show = (items) => weave(items, slots).map((e) => ('item' in e ? e.item : e.card));

  test('o primeiro é sempre uma publicação, e o placar vem logo depois dela', () => {
    expect(show(['a', 'b', 'c', 'd', 'e'])).toEqual(['a', 'placar', 'b', 'desafio', 'c', 'd', 'chama', 'e']);
  });
  test('com poucas publicações, ou nenhuma, nenhum cartão some', () => {
    expect(show(['a'])).toEqual(['a', 'placar', 'desafio', 'chama']);
    expect(show([])).toEqual(['placar', 'desafio', 'chama']);
  });
  test('todas as publicações continuam na página, na mesma ordem (as visualizações dependem disso)', () => {
    const items = Array.from({ length: 60 }, (_, i) => `p${i}`);
    expect(show(items).filter((x) => x[0] === 'p' && x !== 'placar')).toEqual(items);
  });
});

describe('barra do Meu dia', () => {
  const opened = new Set();
  const { dayTasks, unreadDevotional, readDevotional, devotionalOfToday } = loadTs('lib/myDay.ts', {
    './feedViews': { devotionalOpened: (id, seen) => opened.has(id) || !!seen?.has(`devotional_open:${id}`) },
  });
  beforeEach(() => opened.clear());
  const flame = (done, pair = { forming: false, people: [{ counts: true }] }) => ({ mission: { done }, pair });
  const question = (myAnswer) => ({ options: ['a', 'b'], myAnswer });
  const marks = (tasks) => tasks.map((t) => `${t.kind}${t.done ? ' ✓' : ' ○'}`);
  const now = new Date().toISOString();
  const old = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();

  test('conta só o que existe para a pessoa hoje', () => {
    expect(marks(dayTasks(flame(true), question(1), { id: 'd' }, null))).toEqual(['flame ✓', 'question ✓', 'devotional ○']);
    expect(marks(dayTasks(flame(false, null), question(null), undefined, undefined))).toEqual(['question ○']);
    expect(dayTasks(flame(false, null), null, undefined, undefined)).toEqual([]);
  });
  test('grupo por completar, ou quem entrou hoje, não deve a missão', () => {
    expect(dayTasks(flame(false, { forming: true, people: [{}] }), null)).toEqual([]);
    expect(dayTasks(flame(false, { forming: false, people: [{ counts: false }] }), null)).toEqual([]);
  });
  test('devocional: falta até abrir; depois conta como feito', () => {
    const list = [{ id: 'meu', createdAt: now, user: { id: 'eu' } }, { id: 'hoje', createdAt: now, user: { id: 'lider' } }];
    expect(unreadDevotional(list, 'eu', null)).toBeUndefined();
    expect(unreadDevotional(list, 'eu', new Set()).id).toBe('hoje');
    expect(readDevotional(list, 'eu', new Set())).toBeUndefined();
    opened.add('hoje');
    expect(unreadDevotional(list, 'eu', new Set())).toBeUndefined();
    expect(marks(dayTasks(null, null, undefined, readDevotional(list, 'eu', new Set())))).toEqual(['devotional ✓']);
  });
  test('"Continue de onde parou" só traz o devocional publicado hoje', () => {
    const list = [{ id: 'velho', createdAt: old, user: { id: 'lider' } }];
    expect(devotionalOfToday(list, 'eu', new Set())).toBeUndefined();
    expect(unreadDevotional(list, 'eu', new Set()).id).toBe('velho');
    // Lido há dias: não enche a contagem de hoje
    expect(readDevotional(list, 'eu', new Set(['devotional_open:velho']))).toBeUndefined();
  });
});

describe('capítulo da Bíblia em andamento', () => {
  const store = {};
  const load = () => loadTs('lib/bible.ts', { './i18n': { tr: (s) => s, lang: 'pt', isLang: (v) => v === 'pt' || v === 'en' } });
  beforeAll(() => { global.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } }; });
  afterAll(() => { delete global.localStorage; });
  beforeEach(() => { Object.keys(store).forEach((k) => delete store[k]); });

  test('quem nunca abriu a Bíblia não vê nada; quem abriu vê o capítulo onde estava', () => {
    const bible = load();
    expect(bible.placeToContinue()).toBeNull();
    bible.savePlace('JHN', 3);
    expect(bible.placeToContinue()).toEqual({ book: 'JHN', chapter: 3 });
  });
  test('capítulo acabado: oferece o seguinte, e a Bíblia continua a abrir onde a pessoa estava', () => {
    const bible = load();
    bible.savePlace('JHN', 3);
    bible.finishPlace('JHN', 3);
    expect(bible.placeToContinue()).toEqual({ book: 'JHN', chapter: 4 });
    expect(bible.lastPlace()).toMatchObject({ book: 'JHN', chapter: 3 });
    // Fim do livro: o livro seguinte. Fim da Bíblia: nada
    bible.savePlace('JHN', 21); bible.finishPlace('JHN', 21);
    expect(bible.placeToContinue()).toEqual({ book: 'ACT', chapter: 1 });
    bible.savePlace('REV', 22); bible.finishPlace('REV', 22);
    expect(bible.placeToContinue()).toBeNull();
  });
  test('acabar outro capítulo não mexe no lugar; dados estragados não derrubam o feed', () => {
    const bible = load();
    bible.savePlace('PSA', 30);
    bible.finishPlace('JHN', 3);
    expect(bible.placeToContinue()).toEqual({ book: 'PSA', chapter: 30 });
    for (const bad of ['{', '{"book":"XXX","chapter":1}', '{"book":"JHN","chapter":99}']) {
      store['lidera:biblia:onde'] = bad;
      expect(bible.placeToContinue()).toBeNull();
    }
  });
});

describe('doação', () => {
  test('a faixa grande do caixa fica só na Comunidade; o botão "Doar" continua no cabeçalho', () => {
    const app = web('App.tsx');
    expect(app).toContain(`{!guardian && location.pathname === '/comunidade' && <CashPanels variant="strip" />}`);
    expect(app).toContain('{!guardian && <DonateButton />}');
    expect(web('pages/Feed.tsx')).not.toContain('variant="strip"');
  });
  test('no feed, caixa e meta voltam numa linha fina: depois de "Continue de onde parou" e antes do "Meu dia"', () => {
    const feed = web('pages/Feed.tsx');
    const line = feed.indexOf(`{user.role !== 'guardian' && <CashPanels variant="line" />}`);
    expect(line).toBeGreaterThan(feed.indexOf('<ContinueCard '));
    expect(line).toBeLessThan(feed.indexOf('<MyDayCards '));
    expect(line).toBeLessThan(feed.indexOf('<VideoStrip '));
  });
});
