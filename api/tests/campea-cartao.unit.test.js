// O cartão da igreja campeã no topo do feed (web/src/components/Champion.tsx): só aparece quando o servidor manda uma
// campeã, junta os nomes, e a festa na tela inteira sai sozinha uma vez por dia, quando o cartão está à vista.
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const SRC = path.join(__dirname, '../../web/src');
const web = (file) => fs.readFileSync(path.join(SRC, file), 'utf8');

// Um React de faz de conta: guarda o estado do componente, e os efeitos correm quando mudam
let slots; let at; let pending; let party; let answer; let watch; let store;
const react = {
  createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
  Fragment: 'fragment',
  useState: (first) => { const i = at++; if (!(i in slots)) slots[i] = first; return [slots[i], (v) => { slots[i] = v; }]; },
  useRef: (first) => { const i = at++; slots[i] ??= { current: first }; return slots[i]; },
  useEffect: (fn, deps) => { const i = at++; if (!slots[i] || deps.some((d, k) => d !== slots[i][k])) { slots[i] = deps; pending.push(fn); } },
};
const load = () => {
  const { outputText } = ts.transpileModule(web('components/Champion.tsx'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } });
  const fakes = {
    react: { default: react, ...react },
    '../services/api': { api: { getChampion: async () => { if (answer instanceof Error) throw answer; return { data: answer }; } } },
    './Icon': { default: 'Icon' }, './Scoreboard': { monthName: (m) => ({ '2026-12': 'dezembro' })[m] },
    '../lib/motion': { party, PARTY_COLORS: ['#111', '#222', '#333', '#444', '#555', '#666'] },
    '../lib/i18n': { tr: (text, ...args) => args.reduce((s, a, i) => s.replace(`{${i}}`, a), text), LOCALE: 'pt-BR' },
  };
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => fakes[name], mod, mod.exports);
  return mod.exports.default;
};
const text = (n) => (n === null || n === undefined || typeof n === 'boolean' ? '' : Array.isArray(n) ? n.map(text).join('') : typeof n === 'object' ? text(n.props.children) : String(n));
const settle = () => new Promise((resolve) => setImmediate(resolve));

// Abre o feed: devolve o que o cartão mostra
const open = async () => {
  const Card = load();
  slots = [];
  const draw = () => { at = 0; pending = []; const out = Card({}); slots.filter((s) => s && 'current' in Object(s)).forEach((ref) => { ref.current ??= out && {}; }); pending.forEach((fn) => fn()); return out; };
  draw();
  await settle();
  return { shown: draw(), draw };
};
const seeIt = (ratio) => watch([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]);

beforeEach(() => {
  party = jest.fn(); store = {}; watch = null;
  answer = { month: '2026-12', churches: ['Sede', 'Chicopee'], points: 7992, mine: 152 };
  global.IntersectionObserver = class { constructor(fn) { watch = fn; } observe() {} disconnect() {} };
  global.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
});
afterEach(() => { delete global.IntersectionObserver; delete global.localStorage; });

test('sem campeã para festejar (do dia 4 em diante) ou sem rede, o feed fica como sempre', async () => {
  answer = null;
  expect((await open()).shown).toBeNull();
  answer = new Error('Sem ligação');
  expect((await open()).shown).toBeNull();
});

test('dá os parabéns às igrejas que ganharam juntas e diz a cada um quantos pontos são seus', async () => {
  const all = text((await open()).shown);
  expect(all).toContain('Campeãs de dezembro');
  expect(all).toContain('Parabéns, Sede e Chicopee!');
  expect(all).toContain('7.992 pontos · 152 são seus');
});

test('uma igreja só: no singular; quem não somou para ela não vê "0 são seus"', async () => {
  answer = { month: '2026-12', churches: ['Waterbury'], points: 900, mine: 0 };
  const all = text((await open()).shown);
  expect(all).toContain('Campeã de dezembro');
  expect(all).toContain('Parabéns, Waterbury!');
  expect(all).not.toContain('são seus');
  answer = { ...answer, mine: 1 };
  expect(text((await open()).shown)).toContain('900 pontos · 1 é seu');
});

test('a festa na tela inteira sai uma vez por dia, só com o cartão à vista', async () => {
  await open();
  seeIt(0); seeIt(.3);
  expect(party).not.toHaveBeenCalled();
  seeIt(.8); seeIt(0); seeIt(.9);
  expect(party).toHaveBeenCalledTimes(1);
  await open(); seeIt(.8); // abriu o feed de novo no mesmo dia
  expect(party).toHaveBeenCalledTimes(1);
  store['fourux:festa:2026-12'] = 'ontem';
  await open(); seeIt(.8);
  expect(party).toHaveBeenCalledTimes(2);
});

test('fica logo depois dos stories, antes do Desafio do dia', () => {
  const feed = web('pages/Feed.tsx');
  const [stories, champion, challenge] = ['<StoriesBar />', '<ChampionCard />', '<ChallengeCard />'].map((tag) => feed.indexOf(tag));
  expect(stories).toBeGreaterThan(0);
  expect(champion).toBeGreaterThan(stories);
  expect(challenge).toBeGreaterThan(champion);
});
