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
  const slots = [{ after: 1, card: 'placar' }, { after: 2, card: 'versiculo' }, { after: 4, card: 'chama' }];
  const show = (items) => weave(items, slots).map((e) => ('item' in e ? e.item : e.card));

  test('o primeiro é sempre uma publicação, e o placar vem logo depois dela', () => {
    expect(show(['a', 'b', 'c', 'd', 'e'])).toEqual(['a', 'placar', 'b', 'versiculo', 'c', 'd', 'chama', 'e']);
  });
  test('com poucas publicações, ou nenhuma, nenhum cartão some', () => {
    expect(show(['a'])).toEqual(['a', 'placar', 'versiculo', 'chama']);
    expect(show([])).toEqual(['placar', 'versiculo', 'chama']);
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

describe('o que aparece primeiro', () => {
  const feed = web('pages/Feed.tsx');
  const top = feed.slice(feed.indexOf('<div className="feed-main"'));

  test('stories, Desafio do dia, "Continue de onde parou" e "Meu dia", nesta ordem, e um desafio só na página', () => {
    const order = ['<StoriesBar />', '<ChallengeCard />', '<ContinueCard ', '<MyDayCards ', '<VideoStrip '].map((tag) => top.indexOf(tag));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(feed.split('<ChallengeCard />')).toHaveLength(2);
  });
  test('caixa, meta e "Doar" ficam na Comunidade e o "Mais" tem um atalho; no feed e no cabeçalho, nada de valores', () => {
    const community = web('pages/Community.tsx');
    expect(community).toContain('<CashPanels />');
    expect(community).toContain('<DonateButton />');
    expect(web('components/MoreButton.tsx')).toContain('openDonate()');
    for (const file of ['pages/Feed.tsx', 'App.tsx']) expect(web(file)).not.toMatch(/<CashPanels|<DonateButton/);
    // A janela de doar está montada em toda a app: o atalho funciona em qualquer página
    expect(web('App.tsx')).toContain('{!guardian && <DonateHost />}');
  });
  test('barra de baixo: Feed, Jogos, Publicar, Bíblia, Mensagens; a busca fica no cabeçalho, também no celular', () => {
    const app = web('App.tsx');
    const bar = app.slice(app.indexOf('const [feed, , games, bible, messages] = items;'), app.indexOf('const AppShell'));
    const order = ['{link(feed)}', '{link(games)}', 'bottom-nav-publish', '{link(bible)}', '{link(messages)}'].map((x) => bar.indexOf(x));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(bar).not.toContain('search');
    expect(app).toContain('className="icon-btn search-toggle"');
    expect(web('index.css')).not.toMatch(/search-toggle \{ display: none/);
  });
});

describe('publicar com as próprias palavras', () => {
  const { PROMPTS, promptOf } = loadTs('lib/prompts.ts', { './i18n': { tr: (s) => s } });

  test('uma pergunta por dia, igual para todos; "Outra pergunta" passa por todas e volta à primeira', () => {
    const day = (d, h) => new Date(2027, 0, d, h);
    expect(promptOf(0, day(4, 1))).toBe(promptOf(0, day(4, 23)));
    expect(promptOf(0, day(5, 1))).toBe(promptOf(1, day(4, 1)));
    const seen = PROMPTS.map((_, i) => promptOf(i, day(4, 1)));
    expect(new Set(seen).size).toBe(PROMPTS.length);
    expect(promptOf(PROMPTS.length, day(4, 1))).toBe(seen[0]);
  });
  test('são perguntas curtas, e nenhuma pergunta onde a pessoa está, a escola ou um segredo', () => {
    for (const q of PROMPTS) {
      expect(q).toContain('?');
      expect(q.length).toBeLessThanOrEqual(60);
      expect(q).not.toMatch(/onde você|endereço|escola|segredo|telefone|sozinh/i);
    }
  });
  test('o versículo pronto saiu do Publicar: há um cartão só, igual para todos, no feed', () => {
    expect(web('components/Composer.tsx')).not.toMatch(/versesOfTheDay|Versículos de hoje/);
    expect(web('pages/Feed.tsx').split('<VerseCard />')).toHaveLength(2);
  });
});
