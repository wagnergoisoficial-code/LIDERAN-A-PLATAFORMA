// O cartão da igreja campeã no topo do feed (web/src/components/Champion.tsx): só aparece quando o servidor manda uma
// campeã, junta os nomes, e a festa na tela inteira sai sozinha uma vez por dia, quando o cartão está à vista.
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const SRC = path.join(__dirname, '../../web/src');
const web = (file) => fs.readFileSync(path.join(SRC, file), 'utf8');

// Um React de faz de conta: guarda o estado do componente, e os efeitos correm quando mudam
let slots; let at; let pending; let party; let answer; let watch; let store; let sent; let toasts;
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
    '../services/api': { api: { getChampion: async () => { if (answer instanceof Error) throw answer; return { data: answer }; }, sendChampionNotice: (all) => sent(all) } },
    uikit: { default: { notification: (t) => toasts.push(t) } },
    './Icon': { default: 'Icon' }, './Modal': { default: 'Modal' }, './Scoreboard': { monthName: (m) => ({ '2026-12': 'dezembro' })[m] },
    '../lib/motion': { party, PARTY_COLORS: ['#111', '#222', '#333', '#444', '#555', '#666'] },
    '../lib/i18n': { tr: (text, ...args) => args.reduce((s, a, i) => s.replace(`{${i}}`, a), text), LOCALE: 'pt-BR' },
  };
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => fakes[name], mod, mod.exports);
  return mod.exports.default;
};
// Desenha também os componentes de dentro (o botão do líder) e junta o rodapé da janela ao resto
const expand = (n) => (!n || typeof n !== 'object' ? n : Array.isArray(n) ? n.map(expand) : typeof n.type === 'function' ? expand(n.type(n.props)) : { ...n, props: { ...n.props, children: [expand(n.props.children), expand(n.props.footer)] } });
const text = (n) => (n === null || n === undefined || typeof n === 'boolean' ? '' : Array.isArray(n) ? n.map(text).join('') : typeof n === 'object' ? text(n.props.children) : String(n));
const settle = () => new Promise((resolve) => setImmediate(resolve));
const button = (n, label) => (!n || typeof n !== 'object' ? null : Array.isArray(n) ? n.reduce((found, x) => found || button(x, label), null) : n.type === 'button' && text(n).includes(label) ? n : button(n.props.children, label));

// Abre o feed: devolve o que o cartão mostra
const open = async () => {
  const Card = load();
  slots = [];
  const draw = () => { at = 0; pending = []; const out = expand(Card({})); slots.filter((s) => s && 'current' in Object(s)).forEach((ref) => { ref.current ??= out && {}; }); pending.forEach((fn) => fn()); return out; };
  draw();
  await settle();
  return { shown: draw(), draw };
};
const seeIt = (ratio) => watch([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]);

beforeEach(() => {
  party = jest.fn(); store = {}; watch = null; toasts = [];
  sent = jest.fn(async () => ({ data: { people: 25 } }));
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

describe('o líder avisa os jovens', () => {
  const title = '🏆 Sede e Chicopee, campeãs de dezembro';
  const notice = (more) => ({
    champions: { people: 25, phones: 12, sent: false, title, body: 'Parabéns, (nome)!', ...more },
    others: { people: 35, phones: 14, sent: false, title, body: '(nome), o placar zerou.' },
  });
  // Abre a janela do aviso, como o líder
  const openWindow = async () => {
    const { shown, draw } = await open();
    button(shown, 'Avisar os jovens').props.onClick();
    return { shown: draw(), draw };
  };

  test('o botão é só dele: o jovem não vê', async () => {
    expect(button((await open()).shown, 'Avisar os jovens')).toBeNull();
    answer = { ...answer, notice: null };
    expect(button((await open()).shown, 'Avisar os jovens')).toBeNull();
  });

  test('abrir a janela não manda nada: mostra o texto e quantos recebem, em cada grupo', async () => {
    answer = { ...answer, notice: notice() };
    const all = text((await openWindow()).shown);
    for (const part of ['25 jovens · o celular toca em 12', 'Parabéns, (nome)!', 'Os outros jovens', '35 jovens · o celular toca em 14', '(nome), o placar zerou.', 'Mandar para todos (60)', 'Só para os campeões (25)']) expect(all).toContain(part);
    expect(sent).not.toHaveBeenCalled();
  });

  test('para todos: manda uma vez e o botão sai', async () => {
    answer = { ...answer, notice: notice() };
    sent = jest.fn(async () => ({ data: { people: 60 } }));
    const { shown, draw } = await openWindow();
    button(shown, 'Mandar para todos').props.onClick();
    await settle();
    expect(sent.mock.calls).toEqual([[true]]);
    expect(toasts).toEqual([expect.objectContaining({ message: 'Aviso enviado para 60 jovens', status: 'success' })]);
    const after = draw();
    expect(button(after, 'Avisar os jovens')).toBeNull();
    expect(text(after)).toContain('Os jovens já foram avisados');
  });

  test('só para os campeões: depois disso, dá para mandar só para os outros', async () => {
    answer = { ...answer, notice: notice() };
    const { shown, draw } = await openWindow();
    button(shown, 'Só para os campeões').props.onClick();
    await settle();
    expect(sent.mock.calls).toEqual([[false]]);
    button(draw(), 'Avisar os jovens').props.onClick();
    const again = draw();
    expect(text(again)).not.toContain('Parabéns, (nome)!');
    expect(button(again, 'Só para os campeões')).toBeNull();
    expect(button(again, 'Mandar (35)')).not.toBeNull();
    // O mesmo ao abrir o feed de novo
    answer = { ...answer, notice: notice({ sent: true }) };
    expect(button((await openWindow()).shown, 'Mandar (35)')).not.toBeNull();
  });

  test('se o servidor recusar (fora de hora), mostra o motivo e o botão fica', async () => {
    answer = { ...answer, notice: notice() };
    sent = jest.fn(async () => { throw new Error('Este aviso só sai das 8h às 21h'); });
    const { shown, draw } = await openWindow();
    button(shown, 'Mandar para todos').props.onClick();
    await settle();
    expect(toasts).toEqual([expect.objectContaining({ message: 'Este aviso só sai das 8h às 21h', status: 'danger' })]);
    expect(button(draw(), 'Mandar para todos')).not.toBeNull();
  });
});

test('fica logo depois dos stories, antes do Desafio do dia', () => {
  const feed = web('pages/Feed.tsx');
  const [stories, champion, challenge] = ['<StoriesBar />', '<ChampionCard />', '<ChallengeCard />'].map((tag) => feed.indexOf(tag));
  expect(stories).toBeGreaterThan(0);
  expect(champion).toBeGreaterThan(stories);
  expect(challenge).toBeGreaterThan(champion);
});
