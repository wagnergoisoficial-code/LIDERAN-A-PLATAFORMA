// Conquista de Canaã em inglês: nenhuma frase esquecida, a tela inteira em inglês e a semana gravada igual nos dois idiomas.
jest.mock('../src/config/database', () => require('./helpers/canaa-db'));
jest.mock('../src/modules/push/push.service', () => ({ sendToUsers: jest.fn(async () => ({ sent: 0 })) }));

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { db, reset } = require('./helpers/canaa-db');
const canaa = require('../src/modules/games/canaa.service');
const push = require('../src/modules/push/push.service');
const { inLang } = require('../src/shared/i18n');
const { inspect, readsAsPortuguese } = require('../scripts/idiomas');
const Regras = require('../../public/jogos/canaa/regras');

const DIR = path.join(__dirname, '../../public/jogos/canaa');
const HOUR = 3600 * 1000;
const T0 = Date.UTC(2026, 11, 28, 17, 0, 0); // 28/12, meio-dia em Connecticut
const EN = (() => { const window = {}; vm.runInNewContext(fs.readFileSync(path.join(DIR, 'en.js'), 'utf8'), { window }); return window.EN_CANAA; })();
const CLIENTE = fs.readdirSync(DIR).filter((f) => f.endsWith('.js') && !['en.js', 'regras.js', 'cpu.js', 'mapa.js'].includes(f));
const DADOS = [
  ...Object.values(Regras.T).map((t) => t.n), ...Object.values(Regras.CARTAS).flatMap((c) => [c.nome, c.texto]),
  ...Object.values(Regras.NOTICIAS).flatMap((n) => [n.nome, n.texto]), ...Regras.POSTOS.map((p) => p.nome),
];

/** O jogo sem navegador: uma tela de mentira que guarda tudo o que foi escrito nela e deixa tocar nos botões. */
const abreJogo = (dir, idioma, exemplo) => {
  const escrito = [], guardado = new Map(idioma ? [['fourux:idioma', idioma]] : []), tem = new Set(), ouvintes = [], PECAS = ['veu', 'guia', 'certeza', 'fim', 'arena', 'telas'];
  let semente = 7;
  const acaso = () => { semente = (semente * 16807) % 2147483647; return semente / 2147483647; };
  const nota = (html, limpa) => { escrito.push(String(html)); if (limpa) tem.clear(); PECAS.forEach((p) => { if (new RegExp(`class="[^"]*\\b${p}\\b`).test(html)) tem.add(p); }); };
  const pecas = new Map();
  const peca = (sel) => {
    if (pecas.has(sel)) return pecas.get(sel);
    const el = {
      dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} }, className: '', offsetHeight: 200, value: sel === '#ta' ? 'sede' : sel === '#tb' ? 'wat' : sel === '#hora' ? '21' : '',
      set innerHTML(h) { nota(h, sel === '#app'); }, set outerHTML(h) { nota(h); }, set textContent(h) { nota(h); }, get parentElement() { return peca(sel + '^'); },
      insertAdjacentHTML: (_, h) => nota(h), querySelector: acha, querySelectorAll: (s) => (acha(s) ? [acha(s)] : []), getBoundingClientRect: () => ({ left: 0, top: 0, right: 390, bottom: 800, width: 390, height: 800 }),
      remove: () => { const p = PECAS.find((x) => sel.startsWith('.' + x) || sel.endsWith('.' + x)); if (p) tem.delete(p); if (p === 'veu') tem.delete('telas'); }, setAttribute() {}, addEventListener: (t, f) => { if (sel === '#app' && t === 'click') ouvintes.push(f); }, dispatchEvent() {}, scrollIntoView() {}, closest: () => null,
    };
    pecas.set(sel, el); return el;
  };
  function acha(sel) { const p = PECAS.find((x) => sel.startsWith('.' + x) || sel.endsWith('.' + x)); return p && !tem.has(p) ? null : peca(sel); }
  const documento = { title: 'Conquista de Canaã', documentElement: { lang: 'pt-BR' }, hidden: false, querySelector: acha, querySelectorAll: (s) => (acha(s) ? [acha(s)] : []), addEventListener() {} };
  const mat = Object.create(Math); Object.getOwnPropertyNames(Math).forEach((k) => { mat[k] = Math[k]; }); mat.random = acaso;
  const janela = {
    document: documento, localStorage: { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v), removeItem: (k) => guardado.delete(k) }, location: { pathname: '/jogos/canaa/index.html' },
    matchMedia: () => ({ matches: false }), addEventListener() {}, setTimeout: (f, ms) => { if (!(ms >= 5000)) setImmediate(f); }, clearTimeout() {}, setInterval() {}, clearInterval() {}, performance: { now: () => 0 }, console, Math: mat, Date: { now: () => 1.8e12 }, MouseEvent: function MouseEvent() {}, CanaaExemplo: exemplo,
  };
  janela.window = janela; janela.self = janela; vm.createContext(janela);
  const lista = [...fs.readFileSync(path.join(dir, 'index.html'), 'utf8').matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  for (const f of lista) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), janela, { filename: f });
  const clica = async (alvo) => { let para = false; const ev = { target: { closest: alvo, dataset: {} }, clientX: 5, clientY: 5, stopImmediatePropagation: () => { para = true; }, preventDefault() {} }; for (const f of ouvintes) if (!para) f(ev); await respira(); };
  const respira = async () => { for (let i = 0; i < 12; i++) await new Promise((ok) => setImmediate(ok)); };
  const toca = (a, dados = {}) => clica((s) => (s === '[data-a]' ? { ...peca('b:' + a), dataset: { a, ...dados } } : null));
  const terra = (t) => clica((s) => (s === '.terra' ? { dataset: { t } } : null));
  /** Passa por todos os balões do passo a passo que aparecerem agora. */
  const baloes = async () => { for (let i = 0; i < 40 && tem.has('guia'); i++) await clica((s) => (s === '.guia' ? {} : s === '[data-g]' ? { dataset: { g: 'ok' } } : null)); };
  return { janela, documento, escrito, toca, terra, baloes, respira, tem, guardado };
};
/** Joga: os menus, a ajuda e as batalhas pedidas, com cartas, alianças e tutorial. */
const jogaSozinho = async (jogo, batalhas) => {
  const { janela, baloes, respira, tem } = jogo, c = janela.__canaa, toca = async (...x) => { await baloes(); await jogo.toca(...x); }, terra = async (t) => { await baloes(); await jogo.terra(t); }, telas = async () => { for (let i = 0; i < 4; i++) await toca('telaPassa'); };
  await toca('ajuda'); await toca('guiaBotoes'); await toca('guiaDeNovo'); await toca('inicio'); await toca('quem'); await toca('escudo', { m: 'leao' }); await toca('guarda');
  c.eu.honra = 100;
  for (const n of batalhas) {
    c.comeca(n); await respira(); if (n === batalhas[0]) await telas();
    tem.delete('veu');
    for (let noite = 0; c.J && noite < 12; noite++) {
      await toca('solta'); await baloes(); await toca('noticia'); tem.delete('veu');
      const J = c.J, livres = () => janela.Regras.exercito(J.e, 0).total > J.ordens.length, R = janela.Regras, todas = Object.keys(J.e.terras), perto = todas.filter((t) => R.podeIr(J.e, 0, t)), alvo = perto[(noite * 3) % perto.length];
      for (const t of noite < 2 ? todas : []) { await terra(t); await baloes(); }
      if (J.e.regras.alianca) { await toca('alianca'); await toca('mao', { s: String(1 + (noite % (J.m.length - 1))) }); }
      if (J.e.regras.cartas) for (let i = 0; i < 3 && c.J.cartas[i]; i++) { await terra(alvo); await toca('carta', { i: String(i) }); }
      await terra(alvo); await toca('mais'); await baloes(); await toca('solta'); await baloes(); await toca('noite');
      if (tem.delete('certeza')) { await terra(perto.at(-1)); if (livres()) await toca('mais'); await toca('mais'); await toca('menos'); await toca('solta'); await toca(livres() ? 'noiteSim' : 'noite'); }
      for (let i = 0; i < 20000 && c.J && !/veu leve/.test(jogo.escrito.at(-1)) && !(tem.has('veu')); i++) { await new Promise((ok) => setImmediate(ok)); if (tem.has('guia')) await baloes(); }
      tem.delete('veu');
    }
    await respira(); await baloes(); tem.delete('veu'); await toca('caminho');
  }
};
/** Ao vivo, contra o serviço de verdade: a liderança começa a semana, a Ana joga as 7 noites e vê o fim. */
const jogaAoVivo = async (jogo, mesa) => {
  const { janela, baloes, respira, tem } = jogo, toca = async (...x) => { await baloes(); await jogo.toca(...x); }, terra = async (t) => { await baloes(); await jogo.terra(t); };
  // Espera as telas e a noite que passou até nada mais se mexer
  const quieto = async () => { for (let parado = 0; parado < 12;) { const antes = jogo.escrito.length; await respira(); await baloes(); if (tem.has('telas')) await jogo.toca('telaPassa'); parado = jogo.escrito.length === antes ? parado + 1 : 0; } };
  const abre = async () => { await toca('vivo'); await quieto(); tem.delete('veu'); if (janela.__canaa.J) await toca('solta'); await baloes(); };
  mesa.quem = 'ana'; await toca('vivo'); await respira();
  mesa.quem = 'lider'; await toca('vivo'); await respira(); await toca('comeca'); await respira(); await abre();
  await toca('plano'); await toca('repete'); await toca('repete'); await toca('ajuda'); await jogo.toca('guiaBotoes'); tem.delete('veu'); await toca('inicio');
  mesa.quem = 'davi'; await abre(); await toca('inicio');
  for (let noite = 1; noite <= 7; noite++) {
    mesa.quem = 'bia'; await mesa.joga(noite); mesa.quem = noite % 2 ? 'caio' : 'leo'; await mesa.joga(noite + 1);
    mesa.quem = 'ana'; await abre();
    const J = janela.__canaa.J; if (!J) break;
    const R = janela.Regras, todas = Object.keys(J.e.terras), perto = todas.filter((t) => R.podeIr(J.e, 0, t));
    if (noite < 3) for (const t of todas) { await toca('solta'); await terra(t); }
    await toca('solta'); await toca('plano'); await toca('solta'); await terra(perto[noite % perto.length]);
    if (noite === 1 || noite > 4) for (const c of ['cordao', 'trombetas', 'espias']) if (R.cartasDo(R.posto(J.vivo ? mesa.honra() : 0)).includes(c)) await toca('cartaVivo', { c, vale: '1' });
    await toca('manda'); await respira(); await baloes(); await toca('plano'); await toca('solta'); await baloes(); await terra(perto[noite % perto.length]);
    if (noite === 2) { mesa.dia(); await toca('manda'); await quieto(); } else mesa.dia();
    await toca('inicio');
  }
  mesa.quem = 'ana'; await abre(); await toca('inicio'); mesa.quem = 'bia'; await abre(); await toca('inicio'); mesa.quem = 'lider'; await abre(); await toca('nova');
};

/* ─── o que se lê na tela ─── */
const lidos = (escrito) => {
  const textos = new Set();
  for (const html of escrito) {
    for (const m of html.matchAll(/(?:aria-label|placeholder|title|alt)="([^"]*)"/g)) textos.add(m[1]);
    html.split(/<[^>]*>/).forEach((x) => textos.add(x.trim()));
  }
  return [...textos].filter((x) => /[a-zà-ú]/i.test(x));
};
const palavras = (texto) => texto.replace(/<[^>]*>/g, ' ').toLowerCase().match(/[a-zà-ÿ]{2,}/g) || [];
/** Palavras que só existem no português do jogo: se uma aparecer na tela em inglês, sobrou uma frase. */
const SO_PT = (() => { const en = new Set(Object.values(EN).flatMap(palavras)); return new Set(Object.keys(EN).flatMap(palavras).filter((p) => !en.has(p))); })();
const NOMES = /UMADBRÁS|Sede|Chicopee|Waterbury|Danbury/g;
const emPortugues = (escrito) => lidos(escrito).filter((x) => palavras(x.replace(NOMES, '')).some((p) => SO_PT.has(p)) || /[à-ú]/i.test(x.replace(NOMES, '')));

/** Uma semana inteira no idioma dado: a tela e o que ficou no banco. */
const semana = async (idioma) => {
  reset(); push.sendToUsers.mockClear();
  let semente = 7, agora = T0, honra = 0;
  const acaso = jest.spyOn(Math, 'random').mockImplementation(() => { semente = (semente * 16807) % 2147483647; return semente / 2147483647; });
  const at = () => ({ now: new Date(agora) }), user = () => db.users.find((u) => u.id === mesa.quem);
  const mesa = {
    quem: 'ana', honra: () => honra, dia: () => { agora += 24 * HOUR; },
    joga: async (n) => {
      const { war } = await canaa.view(user(), at());
      const perto = Object.keys(war.state.terras).filter((t) => Regras.podeIr(war.state, war.side, t));
      await canaa.play(user(), { land: perto[n % perto.length], night: war.night }, at());
    },
  };
  const pede = (caminho, corpo) => inLang(idioma, async () => {
    try {
      const v = caminho === '/play' ? await canaa.play(user(), corpo, at()) : caminho === '/start' ? await canaa.start(user(), corpo, at()) : caminho === '/repeat' ? await canaa.setRepeat(user(), corpo.repeat, at()) : await canaa.view(user(), at());
      honra = v.honor; return JSON.parse(JSON.stringify(v));
    } catch (e) { throw { status: e.statusCode || 400, message: e.message }; }
  });
  const jogo = abreJogo(DIR, idioma, { pede });
  try { await jogaAoVivo(jogo, mesa); } finally { acaso.mockRestore(); }
  return { escrito: jogo.escrito, banco: JSON.stringify([db.wars, db.moves, db.events]).replace(/\bw\d+/g, 'w') };
};

describe('o dicionário', () => {
  const chaves = new Map(), soltas = [];
  for (const f of CLIENTE) {
    const r = inspect(path.join(DIR, f), fs.readFileSync(path.join(DIR, f), 'utf8'));
    r.keys.forEach((onde, k) => chaves.set(k, onde));
    // Marcas de HTML como <em> não são português
    soltas.push(...r.loose.filter((l) => /precisa da frase/.test(l) || readsAsPortuguese(l.replace(/^[^ ]+: /, '').replace(/<[^>]*(>|$)/g, ' ').replace(/^[^<]*>/, ' ').replace(/…/g, ' '))));
  }
  const REIS = ['Rei de Hazor', 'Rei de Laquis'];
  test('toda frase e todo nome dos dados têm inglês, e nada sobra', () => {
    const precisa = new Set([...chaves.keys(), ...DADOS, ...REIS]);
    expect([...precisa].filter((k) => !String(EN[k] ?? '').trim())).toEqual([]);
    expect(Object.keys(EN).filter((k) => !precisa.has(k))).toEqual([]);
  });
  test('os mesmos valores nos dois idiomas, sem travessão nem acento português', () => {
    const vagas = (t) => (t.match(/\{\d+\}/g) || []).sort().join();
    expect(Object.entries(EN).filter(([pt, en]) => vagas(pt) !== vagas(en) || /[—ãõçáéíóúâêô]/i.test(en))).toEqual([]);
  });
  test('nenhuma frase solta fora de tr', () => { expect(soltas).toEqual([]); });
  test('sem escolha, ou sem localStorage, tudo fica em português', () => {
    const { janela, documento } = abreJogo(DIR);
    expect([janela.IDIOMA, janela.LOCALE_JOGO, documento.documentElement.lang, documento.title]).toEqual(['pt', 'pt-BR', 'pt-BR', 'Conquista de Canaã']);
    expect(Object.keys(EN).filter((k) => janela.tr(k) !== k || janela.trData(k) !== k)).toEqual([]);
    expect(janela.horaJogo(21)).toBe('21h');
    const window = {}; vm.runInNewContext(fs.readFileSync(path.join(DIR, 'idioma.js'), 'utf8'), { window });
    expect(window.tr('Noite {0} de {1}', 2, 7)).toBe('Noite 2 de 7');
  });
});

describe('a tela em inglês', () => {
  test('título, idioma da página e hora', () => {
    const { janela, documento } = abreJogo(DIR, 'en');
    expect([janela.LOCALE_JOGO, documento.documentElement.lang, documento.title]).toEqual(['en-US', 'en-US', 'Conquest of Canaan']);
    expect([18, 21, 22].map(janela.horaJogo)).toEqual(['6 PM', '9 PM', '10 PM']);
  });
  test('sozinho: menus, ajuda, tutorial e batalhas sem português', async () => {
    const jogo = abreJogo(DIR, 'en');
    await jogaSozinho(jogo, [1, 2, 4, 5]);
    const textos = lidos(jogo.escrito);
    for (const x of ['How to play', 'Jericho', 'Nightfall', 'Scarlet cord']) expect(textos).toContain(x);
    expect(emPortugues(jogo.escrito)).toEqual([]);
  }, 60000);
  test('ao vivo: a semana inteira sem português, e o banco igual ao de quem joga em português', async () => {
    const pt = await semana('pt'), en = await semana('en');
    expect(lidos(en.escrito)).toEqual(expect.arrayContaining(['King of Hazor', 'Church plan', 'New week']));
    expect(emPortugues(pt.escrito).length).toBeGreaterThan(100); // o detetor funciona
    expect(emPortugues(en.escrito)).toEqual([]);
    expect(pt.banco).toContain('Rei de Hazor');
    expect(en.banco).toBe(pt.banco);
  }, 60000);
  test('cada pedido leva o idioma', async () => {
    for (const idioma of ['pt', 'en']) {
      const jogo = abreJogo(DIR, idioma), pedidos = [];
      jogo.guardado.set('auth_token', 'x');
      jogo.janela.fetch = async (url, o) => { pedidos.push([url, o.headers['X-Idioma']]); return { ok: false, status: 400, json: async () => null }; };
      await jogo.toca('vivo'); await jogo.respira();
      expect(pedidos).toEqual([['/api/games/canaa', idioma]]);
      expect(lidos(jogo.escrito)).toContain(idioma === 'en' ? "That didn&#39;t work. Try again." : 'Não deu certo. Tente de novo.');
    }
  });
});

describe('o servidor', () => {
  beforeEach(() => { reset(); push.sendToUsers.mockClear(); });
  const at = (h = 0) => ({ now: new Date(T0 + h * HOUR) }), user = (id) => db.users.find((u) => u.id === id);
  const comeca = () => canaa.start(user('lider'), { teamA: 'sede', teamB: 'wat', hour: 21 }, at());
  test('erros e reis no idioma do pedido; o que fica gravado, em português', async () => {
    await expect(inLang('en', () => canaa.start(user('lider'), { teamA: 'sede', teamB: 'sede', hour: 21 }, at()))).rejects.toThrow('Choose two different churches');
    await inLang('en', comeca);
    const reis = async (idioma) => (await inLang(idioma, () => canaa.view(user('ana'), at()))).war.sides.slice(2).map((s) => s.name);
    expect(await reis('en')).toEqual(['King of Hazor', 'King of Lachish']);
    expect(await reis('pt')).toEqual(['Rei de Hazor', 'Rei de Laquis']);
    expect(JSON.parse(db.wars[0].sides).slice(2).map((s) => s.name)).toEqual(['Rei de Hazor', 'Rei de Laquis']);
    await expect(inLang('en', () => canaa.play(user('ana'), { land: 'jeb', night: 1 }, at()))).rejects.toThrow('That land is too far away');
    await expect(canaa.play(user('ana'), { land: 'jeb', night: 1 }, at())).rejects.toThrow('Essa terra está longe demais');
  });
});
