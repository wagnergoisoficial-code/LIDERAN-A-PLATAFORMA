// Página aberta no celular quando sai uma versão nova (web/src/lib/freshVersion.ts): recarrega ao voltar ao feed,
// e só então. Em 29/12/2026 um iPhone ficou com a versão antiga na aba depois de duas publicações.
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

let lib; let version; let pathname; let radio; let effects; let doc; let reload; let busy;

const load = () => {
  const { outputText } = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../../web/src/lib/freshVersion.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const mod = { exports: {} };
  const fakes = {
    react: { useRef: (current) => ({ current }), useEffect: (fn) => effects.push(fn) },
    'react-router-dom': { useLocation: () => ({ pathname }) },
    '../services/api': { api: { getVersion: async () => { if (version instanceof Error) throw version; return { data: { version } }; } } },
    './radio': { useRadio: () => ({ state: radio }) },
  };
  new Function('require', 'module', 'exports', outputText)((name) => fakes[name], mod, mod.exports);
  return mod.exports;
};
const settle = () => new Promise((resolve) => setImmediate(resolve));
let leave = null;
// Abre (ou muda de página): corre o efeito, que já confere a versão
const go = async (to) => { pathname = to; effects = []; if (leave) leave(); lib.FreshVersion(); leave = effects[0](); await settle(); };
const comeBack = async () => { doc.on.visibilitychange(); await settle(); };

beforeEach(() => {
  version = 'v1'; radio = 'idle'; busy = {}; leave = null; reload = jest.fn();
  doc = { visibilityState: 'visible', on: {}, addEventListener(name, fn) { this.on[name] = fn; }, removeEventListener() {}, querySelector: (q) => ((/dialog/.test(q) ? busy.dialog : busy.youtube) ? {} : null), querySelectorAll: (q) => (/audio/.test(q) ? busy.media || [] : busy.fields || []) };
  global.document = doc;
  global.window = { location: { reload }, addEventListener() {}, removeEventListener() {} };
  lib = load();
});
afterEach(() => { delete global.document; delete global.window; });

test('mesma versão: voltar ao app não recarrega', async () => {
  await go('/'); await comeBack(); await comeBack();
  expect(reload).not.toHaveBeenCalled();
});

test('versão nova: recarrega ao voltar ao app, com o feed aberto', async () => {
  await go('/'); version = 'v2';
  expect(reload).not.toHaveBeenCalled();
  await comeBack();
  expect(reload).toHaveBeenCalledTimes(1);
});

test('versão nova noutra página: espera a pessoa entrar no feed', async () => {
  await go('/jogos/quiz'); version = 'v2'; await comeBack();
  expect(reload).not.toHaveBeenCalled();
  await go('/');
  expect(reload).toHaveBeenCalledTimes(1);
});

test.each([
  ['janela aberta (publicar, story)', () => { busy.dialog = true; }],
  ['comentário a meio', () => { busy.fields = [{ value: ' oi' }]; }],
  ['vídeo com som', () => { busy.media = [{ paused: false, muted: false }]; }],
  ['vídeo com som que o iPhone pausou ao sair', () => { busy.media = [{ paused: true, muted: false, ended: false, currentTime: 12 }]; }],
  ['vídeo do YouTube aberto no feed', () => { busy.youtube = true; }],
  ['rádio tocando', () => { radio = 'playing'; }],
])('com %s não recarrega; acabou, recarrega na volta seguinte', async (_, start) => {
  await go('/'); version = 'v2'; start(); await go('/');
  expect(reload).not.toHaveBeenCalled();
  busy = {}; radio = 'idle'; await go('/');
  expect(reload).toHaveBeenCalledTimes(1);
});

test('vídeo mudo, por começar ou já terminado e campo vazio não impedem', async () => {
  await go('/'); version = 'v2'; busy = { media: [{ paused: false, muted: true }, { paused: true, muted: false, currentTime: 0 }, { paused: true, muted: false, ended: true, currentTime: 9 }], fields: [{ value: '' }] }; await comeBack();
  expect(reload).toHaveBeenCalledTimes(1);
});

test('sem rede ou sem versão no servidor: nada acontece, e confere de novo depois', async () => {
  await go('/'); version = new Error('rede'); await comeBack(); version = null; await comeBack();
  expect(reload).not.toHaveBeenCalled();
  version = 'v2'; await comeBack();
  expect(reload).toHaveBeenCalledTimes(1);
});
