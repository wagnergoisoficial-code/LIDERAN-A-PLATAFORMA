// O topo do feed: o placar das igrejas, "Hoje" (Chama Viva, Desafio do dia e os botões do dia), depois as pessoas, com os outros cartões no meio delas; e o ☰, com tudo
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const web = (file) => fs.readFileSync(path.join(__dirname, '../../web/src', file), 'utf8');
const loadTs = (file, stubs = {}) => {
  const { outputText } = ts.transpileModule(web(file), { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, jsx: ts.JsxEmit.React } });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', outputText)(mod, mod.exports, (name) => stubs[name] ?? require(name));
  return mod.exports;
};

describe('cartões no meio das publicações', () => {
  const { weave } = loadTs('lib/feedSlots.ts');
  const slots = [{ after: 1, card: 'versiculo' }, { after: 2, card: 'radio' }, { after: 4, card: 'ideias' }];
  const show = (items) => weave(items, slots).map((e) => ('item' in e ? e.item : e.card));

  test('o primeiro é sempre uma publicação, e cada cartão vem depois do número certo delas', () => {
    expect(show(['a', 'b', 'c', 'd', 'e'])).toEqual(['a', 'versiculo', 'b', 'radio', 'c', 'd', 'ideias', 'e']);
  });
  test('com poucas publicações, ou nenhuma, nenhum cartão some', () => {
    expect(show(['a'])).toEqual(['a', 'versiculo', 'radio', 'ideias']);
    expect(show([])).toEqual(['versiculo', 'radio', 'ideias']);
  });
  test('todas as publicações continuam na página, na mesma ordem (as visualizações dependem disso)', () => {
    const items = Array.from({ length: 60 }, (_, i) => `p${i}`);
    expect(show(items).filter((x) => x[0] === 'p')).toEqual(items);
  });
});

describe('os botões de "Hoje"', () => {
  const opened = new Set();
  const { dayTasks, unreadDevotional, readDevotional } = loadTs('lib/myDay.ts', {
    './feedViews': { devotionalOpened: (id, seen) => opened.has(id) || !!seen?.has(`devotional_open:${id}`) },
  });
  beforeEach(() => opened.clear());
  const question = (myAnswer, options = ['a', 'b']) => ({ options, myAnswer });
  const marks = (tasks) => tasks.map((t) => `${t.kind}${t.done ? ' ✓' : ' ○'}`);
  const now = new Date().toISOString();
  const old = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
  const nobody = new Set();

  test('sempre na mesma ordem; o feito é o que já deu pontos hoje', () => {
    expect(marks(dayTasks(question(null), undefined, undefined, nobody))).toEqual(['question ○', 'bible ○', 'quiz ○']);
    expect(marks(dayTasks(question(1), undefined, undefined, new Set(['biblia', 'quiz', 'curtida'])))).toEqual(['question ✓', 'bible ✓', 'quiz ✓']);
  });
  test('enquanto a pergunta não chega, o lugar dela fica guardado; sem pergunta hoje, sai', () => {
    expect(marks(dayTasks(undefined, undefined, undefined, nobody))).toEqual(['question ○', 'bible ○', 'quiz ○']);
    for (const none of [null, question(null, [])]) expect(marks(dayTasks(none, undefined, undefined, nobody))).toEqual(['bible ○', 'quiz ○']);
  });
  test('devocional: só entra quando há um; falta até abrir, e depois conta como feito', () => {
    const list = [{ id: 'meu', createdAt: now, user: { id: 'eu' } }, { id: 'hoje', createdAt: now, user: { id: 'lider' } }];
    const today = (seen) => { const unread = unreadDevotional(list, 'eu', seen); return marks(dayTasks(null, unread, unread || readDevotional(list, 'eu', seen), nobody)); };
    expect(today(null)).toEqual(['bible ○', 'quiz ○']);
    expect(unreadDevotional(list, 'eu', new Set()).id).toBe('hoje');
    expect(today(new Set())).toEqual(['bible ○', 'quiz ○', 'devotional ○']);
    opened.add('hoje');
    expect(today(new Set())).toEqual(['bible ○', 'quiz ○', 'devotional ✓']);
    // Lido há dias: não volta hoje
    opened.clear();
    expect(readDevotional([{ id: 'velho', createdAt: old, user: { id: 'lider' } }], 'eu', new Set(['devotional_open:velho']))).toBeUndefined();
  });
});

describe('o placar no topo: cabo de guerra entre as duas igrejas', () => {
  const t = (text, ...args) => args.reduce((s, a, i) => s.replace(`{${i}}`, a), text);
  const { raceLine, pull, spokenName } = loadTs('lib/race.ts', { './i18n': { tr: t, LOCALE: 'pt-BR' } });

  test('atrás: diz quantos pontos faltam para passar (empatar não basta)', () => {
    expect(raceLine(418, 522)).toBe('Faltam 105 pontos para a sua igreja passar');
    expect(raceLine(521, 522)).toBe('Faltam 2 pontos para a sua igreja passar');
    expect(raceLine(5000, 7992)).toBe('Faltam 2.993 pontos para a sua igreja passar');
  });
  test('na frente, empatada, no zero a zero e sem igreja escolhida', () => {
    expect(raceLine(522, 418)).toBe('A sua igreja está 104 pontos na frente');
    expect(raceLine(523, 522)).toBe('A sua igreja está 1 ponto na frente');
    expect(raceLine(522, 522)).toBe('Empate! Mais 1 ponto e a sua igreja passa');
    expect(raceLine(0, 0)).toBe('Começou agora! O primeiro ponto pode ser seu');
    expect(raceLine(null, 522)).toBe('Qual é a sua igreja? Toque para escolher');
  });
  test('a cor avança com os pontos; quem está longe encolhe só até caber o nome', () => {
    expect(pull(418, 522)).toBe(44.5);
    expect(pull(448, 522)).toBeGreaterThan(pull(418, 522));
    expect([pull(0, 0), pull(10, 990), pull(990, 10), pull(0, 30)]).toEqual([50, 42, 58, 42]);
  });
  test('as igrejas que somam juntas aparecem como se fala', () => {
    expect([spokenName('Sede + Chicopee'), spokenName('Waterbury')]).toEqual(['Sede e Chicopee', 'Waterbury']);
  });
});

describe('a Chama Viva no topo: uma frase e um botão só', () => {
  const t = (text, ...args) => args.reduce((s, a, i) => s.replace(`{${i}}`, a), text);
  const react = { createContext: () => ({}), useState: () => [], useEffect: () => {}, useRef: () => ({}), useCallback: (f) => f };
  const { tileOf } = loadTs('components/Flame.tsx', {
    react: { default: react, ...react }, 'react-router-dom': {}, uikit: {}, '../services/api': {}, './Scoreboard': {}, './Engage': {}, './Avatar': {}, './Icon': {}, './Modal': {},
    '../lib/i18n': { tr: t, trx: t, LOCALE: 'pt-BR' },
  });
  const me = (extra) => ({ id: 'eu', name: 'Eu de Teste', counts: true, done: false, ...extra });
  const friend = (name, extra) => ({ id: name, name: `${name} de Teste`, counts: true, done: false, ...extra });
  const state = (extra = {}) => ({ pair: null, invites: [], waiting: [], cooldown: false, groupSize: 4, mission: { done: false }, ...extra });
  const withPair = (people, done = false, extra = {}) => state({ mission: { done }, pair: { people, count: 5, record: 7, out: null, nudgesLeft: 2, ...extra } });
  const says = (s) => { const { line, label, act } = tileOf(s); return [line, label, act]; };

  test('quem não tem chama: chamar um amigo, aceitar o convite ou esperar', () => {
    expect(says(state())).toEqual(['1 minuto por dia, com um amigo', 'Chamar amigo', 'invite']);
    expect(says(state({ invites: [{ id: '1', from: friend('Bruna') }], waiting: [{ to: friend('Ana') }] }))).toEqual(['Bruna te chamou!', 'Aceitar', 'accept']);
    expect(says(state({ waiting: [{ to: friend('Ana') }] }))).toEqual(['Esperando Ana', 'Chamar mais', 'invite']);
    expect(says(state({ waiting: ['Ana', 'Bia', 'Caio'].map((n) => ({ to: friend(n) })) }))).toEqual(['Esperando Ana, Bia e Caio', 'Ver a chama', 'open']);
    expect(says(state({ cooldown: true }))).toEqual(['Amanhã você já pode entrar em outra', 'Ver a chama', 'open']);
  });
  test('falta a minha missão: o botão abre a missão de 1 minuto', () => {
    expect(says(withPair([me(), friend('Tiago', { done: true })]))).toEqual(['Tiago já fez. Falta você!', 'Fazer · 1 min', 'mission']);
    expect(says(withPair([me(), friend('Tiago')]))).toEqual(['Falta a sua missão de hoje', 'Fazer · 1 min', 'mission']);
  });
  test('já fiz: chamar quem falta, enquanto houver chamadas; todos fizeram, acesa', () => {
    const mine = me({ done: true });
    expect(says(withPair([mine, friend('Helena')], true))).toEqual(['Falta Helena', 'Chamar', 'nudge']);
    expect(says(withPair([mine, friend('Ana'), friend('Bia'), friend('Caio', { done: true })], true))).toEqual(['Faltam Ana e Bia', 'Chamar', 'nudge']);
    expect(says(withPair([mine, friend('Helena')], true, { nudgesLeft: 0 }))).toEqual(['Falta Helena', 'Ver a chama', 'open']);
    expect(says(withPair([mine, friend('Helena', { done: true })], true))).toEqual(['Acesa hoje!', 'Ver a chama', 'open']);
  });
  test('apagada: reacender, sem culpar ninguém; quem entrou hoje só conta amanhã', () => {
    expect(says(withPair([me(), friend('Júlia')], false, { out: { day: '2026-12-30', count: 7 } }))).toEqual(['Apagou. Recorde: 7', 'Reacender', 'relight']);
    expect(says(withPair([me({ counts: false }), friend('Ana'), friend('Bia')]))).toEqual(['A sua missão conta a partir de amanhã', 'Ver a chama', 'open']);
  });
});

describe('☰ "Tudo na Fourux" e "Meu dia": nenhum botão leva a uma página que não existe', () => {
  const routes = new Set([...web('App.tsx').matchAll(/<Route path="([^"]+)"/g)].map((m) => m[1]));
  test('o ☰ tem tudo, com nome', () => {
    const more = web('components/MoreButton.tsx');
    for (const name of ['Chama Viva', 'Placar', 'Meu dia', 'Comunidade', 'Agenda', 'Vídeos', 'Rádio', 'Ideias', 'Minha árvore', 'Palavra profética', 'Precisa conversar?', 'Doar']) expect(more).toContain(`label: tr('${name}')`);
    const places = [...more.matchAll(/go\('([^']+)'\)/g)].map((m) => m[1]);
    expect(places.length).toBeGreaterThanOrEqual(9);
    // As páginas do painel estão escritas sem o "/painel/" da frente
    for (const to of places) expect([to, routes.has(to.replace('/painel/', ''))]).toEqual([to, true]);
  });
  test('"Meu dia": o que ainda falta hoje leva direto ao lugar', () => {
    const page = web('pages/MyDay.tsx');
    const where = new Function(`return ${page.match(/const WHERE[^=]*= (\{[^}]*\})/)[1]}`)();
    // A missão do dia é a soma de outras, e publicar abre a janela
    const daily = require('../src/modules/points/day.service').DAILY.map((d) => d.key).filter((k) => !['missao', 'publicacao'].includes(k));
    for (const key of daily) expect([key, routes.has(where[key])]).toEqual([key, true]);
    expect(page).toContain("i.key === 'publicacao' ? () => openComposer()");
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

  test('stories, a campeã (no começo do mês), o placar, "Hoje", os avisos do celular e os vídeos, nesta ordem', () => {
    const order = ['<StoriesBar />', '<ChampionCard />', '<Scoreboard />', '<Today ', '<PushPrompt />', '<VideoStrip '].map((tag) => top.indexOf(tag));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  test('a rádio é a segunda bolinha dos stories; a faixa no meio do feed fica só para quem não vê stories', () => {
    const bar = web('components/Stories.tsx').slice(web('components/Stories.tsx').indexOf('export const StoriesBar'));
    const [mine, radio, others] = ["tr('Seu story')", '<RadioBubble />', 'others.map('].map((x) => bar.indexOf(x));
    expect(mine).toBeGreaterThan(0);
    expect(radio).toBeGreaterThan(mine);
    expect(others).toBeGreaterThan(radio);
    expect(feed.match(/<RadioStrip/g)).toHaveLength(1);
    expect(feed).toContain('{!youth && <RadioStrip />}');
  });
  test('a Chama Viva e o desafio abrem "Hoje", lado a lado, e não se repetem no meio do feed', () => {
    const today = web('components/Today.tsx');
    const [flame, challenge, row] = ['<FlameTile />', '<ChallengeCard />', 'className="today-row"'].map((tag) => today.indexOf(tag));
    expect(flame).toBeGreaterThan(0);
    expect(challenge).toBeGreaterThan(flame);
    expect(row).toBeGreaterThan(challenge);
    expect(feed).not.toMatch(/<FlameTile|<ChallengeCard|<DailyQuestionCard/);
    expect(feed.match(/<Scoreboard/g)).toHaveLength(1);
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
