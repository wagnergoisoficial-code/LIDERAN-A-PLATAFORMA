// A bandeirinha de denunciar fica no topo da conversa, e um toque sem querer já mandava a denúncia ao líder (01/01/2027).
// Agora abre uma pergunta, e só "Denunciar" envia (web/src/components/ReportButton.tsx).
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const SRC = path.join(__dirname, '../../web/src');
const web = (file) => fs.readFileSync(path.join(SRC, file), 'utf8');

// Um React de faz de conta: guarda o estado de cada componente e devolve o que ele desenha
let slots; let at; let effects; let createReport; let lib;
const draw = (element, store) => { slots = store; at = 0; return element.type(element.props); };
const hook = (first) => { const mine = slots; const i = at++; if (!(i in mine)) mine[i] = first(); return [mine[i], (value) => { mine[i] = value; }]; };
const react = {
  createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
  Fragment: 'fragment',
  useState: (first) => hook(() => first),
  useEffect: (fn) => { hook(() => effects.push(fn)); },
  useId: () => 'id',
};
const load = () => {
  const { outputText } = ts.transpileModule(web('components/ReportButton.tsx'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } });
  const fakes = {
    react: { default: react, ...react },
    uikit: { default: { notification() {} } },
    '../services/api': { api: { createReport } },
    './Icon': { default: 'Icon' }, './Modal': { default: 'Modal' }, './Counsel': { CrisisNote: 'CrisisNote' },
    '../lib/i18n': { tr: (text) => text },
  };
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => fakes[name], mod, mod.exports);
  return mod.exports;
};
const find = (node, test, found = []) => {
  if (Array.isArray(node)) node.forEach((n) => find(n, test, found));
  else if (node && node.props) { if (test(node)) found.push(node); find(node.props.children, test, found); find(node.props.footer, test, found); }
  return found;
};
const settle = () => new Promise((resolve) => setImmediate(resolve));

// Toca em denunciar, como fazem a bandeirinha e os menus; devolve a janela que se abriu
const tap = (type, id) => {
  const host = []; const inside = [];
  effects = [];
  draw({ type: lib.ReportHost, props: {} }, host);
  effects.forEach((fn) => fn());
  const answer = lib.sendReport(type, id);
  const dialog = () => { const el = draw({ type: lib.ReportHost, props: {} }, host); return el && draw(el, inside); };
  return {
    answer, dialog,
    choose: (label) => find(dialog(), (n) => n.props.className === 'chip' && n.props.children.includes(label))[0].props.onClick(),
    write: (text) => find(dialog(), (n) => n.type === 'textarea')[0].props.onChange({ target: { value: text } }),
    press: async () => { dialog().props.onSubmit({ preventDefault() {} }); await settle(); },
  };
};

beforeEach(() => { createReport = jest.fn(async () => ({ success: true })); lib = load(); });

test('um toque só pergunta: nada é enviado, e cancelar não denuncia ninguém', async () => {
  const t = tap('conversation', 'c1');
  await settle();
  expect(createReport).not.toHaveBeenCalled();
  expect(t.dialog().props.title).toBe('Denunciar esta conversa ao líder?');
  t.dialog().props.onClose();
  expect(await t.answer).toBe(false);
  expect(t.dialog()).toBeNull();
  expect(createReport).not.toHaveBeenCalled();
});

test('"Denunciar" envia sem exigir motivo', async () => {
  const t = tap('conversation', 'c1');
  await t.press();
  expect(await t.answer).toBe(true);
  expect(createReport.mock.calls).toEqual([[{ targetType: 'conversation', targetId: 'c1' }]]);
  expect(t.dialog()).toBeNull();
});

test('com motivo e texto, os dois vão para o líder; havendo possível perigo, aparece para onde ligar', async () => {
  const t = tap('profile', 'p1');
  expect(find(t.dialog(), (n) => n.type === 'textarea' || n.type === 'CrisisNote')).toEqual([]);
  t.choose('Me deixou desconfortável');
  expect(find(t.dialog(), (n) => n.type === 'CrisisNote')).toHaveLength(0);
  t.choose('Pediu foto, segredo ou encontro');
  expect(find(t.dialog(), (n) => n.type === 'CrisisNote')).toHaveLength(1);
  t.write('  Foi ontem  ');
  await t.press();
  expect(createReport.mock.calls).toEqual([[{ targetType: 'profile', targetId: 'p1', reason: 'pedido', details: 'Foi ontem' }]]);
});

test('sem rede, a janela continua aberta para tentar de novo', async () => {
  createReport.mockRejectedValueOnce(new Error('Sem ligação'));
  const t = tap('post', 'x1');
  await t.press();
  expect(t.dialog().props.title).toBe('Denunciar esta publicação ao líder?');
  await t.press();
  expect(await t.answer).toBe(true);
  expect(createReport).toHaveBeenCalledTimes(2);
});

test('os motivos do site são os que o servidor conhece', () => {
  const server = fs.readFileSync(path.join(__dirname, '../src/modules/reports/report.service.js'), 'utf8');
  const known = [.../const REASONS = \{([\s\S]*?)\n\};/.exec(server)[1].matchAll(/^ {2}(\w+): trKey\('(.+)'\),$/gm)].map((m) => [m[1], m[2]]);
  expect(Object.entries(lib.REPORT_REASONS)).toEqual(known);
});

test('a pergunta está na moldura da app para todos (também para os pais), e nada mais no site envia denúncias', () => {
  expect(web('App.tsx')).toMatch(/^ +<ReportHost \/>$/m);
  const files = fs.readdirSync(SRC, { recursive: true }).filter((f) => /\.tsx?$/.test(f) && web(f).includes('createReport'));
  expect(files.map((f) => f.split(path.sep).join('/')).sort()).toEqual(['components/ReportButton.tsx', 'services/api.ts']);
});
