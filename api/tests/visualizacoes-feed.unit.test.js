// Envio das visualizações do feed (web/src/lib/feedViews.ts): o que conta como visto, os lotes e a nova tentativa.
// O defeito de 28/12/2026: a lista mudava enquanto a página ainda carregava, nada era observado e nada era gravado.
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

let effects; let observers; let send; let views; let root;

const load = () => {
  const file = path.join(__dirname, '../../web/src/lib/feedViews.ts');
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const refs = { current: new Map() };
  const mod = { exports: {} };
  const fake = (name) => (name === 'react' ? { useRef: () => refs, useEffect: (fn, deps) => effects.push({ fn, deps }) } : { sendFeedViews: send });
  new Function('require', 'module', 'exports', outputText)(fake, mod, mod.exports);
  return mod.exports;
};
// Uma "renderização": corre o efeito da observação (a limpeza do anterior primeiro)
let cleanup = null;
const render = (keys) => {
  effects = [];
  views.useFeedViews({ current: root }, keys);
  if (cleanup) cleanup();
  cleanup = effects[0].fn() || null;
};
const item = (key) => ({ dataset: { feedKey: key }, isConnected: true });
const show = (el, ratio, visible = ratio * 400) => observers.at(-1).cb([{ target: el, isIntersecting: ratio > 0, intersectionRatio: ratio, intersectionRect: { height: visible }, rootBounds: { height: 700 } }]);
const sentKeys = () => send.mock.calls.flatMap(([items]) => items.map((i) => `${i.kind}:${i.id}`));

beforeEach(() => {
  jest.useFakeTimers();
  observers = []; cleanup = null;
  root = { items: [], querySelectorAll() { return this.items; } };
  send = jest.fn(async () => true);
  global.IntersectionObserver = class { constructor(cb) { this.cb = cb; this.els = []; observers.push(this); } observe(el) { this.els.push(el); } disconnect() { this.els = []; } };
  views = load();
});
afterEach(() => { jest.useRealTimers(); delete global.IntersectionObserver; });

test('enquanto carrega não observa nada; quando os itens aparecem, observa todos', () => {
  render('');
  expect(observers).toHaveLength(0);
  root.items = [item('post:1'), item('prayer:2')];
  render('post:1,prayer:2');
  expect(observers.at(-1).els).toHaveLength(2);
});

test('0,7 s na tela conta uma vez; passar depressa não conta', () => {
  const [a, b] = root.items = [item('post:1'), item('post:2')];
  render('post:1,post:2');
  show(a, 1); jest.advanceTimersByTime(500); show(a, 0);
  show(b, 0.7); jest.advanceTimersByTime(800); show(b, 0); show(b, 1);
  jest.advanceTimersByTime(5000);
  expect(sentKeys()).toEqual(['post:2']);
});

test('uma página nova não faz perder o item que já está na tela', () => {
  const a = item('post:1'); root.items = [a];
  render('post:1');
  show(a, 1); jest.advanceTimersByTime(500);
  root.items = [a, item('post:9')];
  render('post:1,post:9');
  show(a, 1); jest.advanceTimersByTime(300); show(a, 0);
  jest.advanceTimersByTime(4000);
  expect(sentKeys()).toEqual(['post:1']);
});

test('item mais alto do que a tela conta quando ocupa 60% dela', () => {
  const tall = item('post:1'); root.items = [tall];
  render('post:1');
  show(tall, 0.2, 300); jest.advanceTimersByTime(5000);
  expect(send).not.toHaveBeenCalled();
  show(tall, 0.4, 600); jest.advanceTimersByTime(5000);
  expect(sentKeys()).toEqual(['post:1']);
});

test('envio que falha volta para a fila e é mandado de novo', async () => {
  send.mockImplementationOnce(async () => false);
  const a = item('post:1'); root.items = [a];
  render('post:1');
  show(a, 1);
  await jest.advanceTimersByTimeAsync(5000);
  expect(send).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(15000);
  expect(sentKeys()).toEqual(['post:1', 'post:1']);
  await jest.advanceTimersByTimeAsync(60000);
  expect(send).toHaveBeenCalledTimes(2);
});

test('abrir o devocional é gravado na hora e fica lembrado', () => {
  expect(views.devotionalOpened('d1', new Set())).toBe(false);
  views.markDevotionalOpened('d1');
  expect(sentKeys()).toEqual(['devotional_open:d1']);
  expect(views.devotionalOpened('d1', null)).toBe(true);
  expect(views.devotionalOpened('d2', new Set(['devotional_open:d2']))).toBe(true);
  expect(views.devotionalOpened('d3', new Set(['devotional:d3']))).toBe(false); // só passou por ele
});
