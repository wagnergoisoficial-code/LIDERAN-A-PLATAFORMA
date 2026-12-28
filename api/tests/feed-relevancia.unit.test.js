// Algoritmo do feed v1 (web/src/lib/feedRank.ts): nota de relevância, topo com 5, autor repetido e "ação pendente primeiro"
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const loadTs = (file) => {
  const src = fs.readFileSync(path.join(__dirname, '../../web/src/lib', file), 'utf8');
  const { outputText } = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 } });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', outputText)(mod, mod.exports, require);
  return mod.exports;
};
const { scoreOf, rankSegment, pickTop, spreadAuthors, WEIGHTS } = loadTs('feedRank.ts');

const H = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 28, 18);
const item = (key, over = {}) => ({ key, info: { kind: 'post', at: NOW, author: key, official: 0, pending: null, comments: 0, reactions: 0, ...over } });
const infoOf = (x) => x.info;
const keys = (list) => list.map((x) => x.key);

test('a nota soma base, oficial, pendente e conversa, e cai pela metade a cada 12 horas', () => {
  const fresh = scoreOf(item('a').info, NOW, false);
  expect(fresh).toBe(WEIGHTS.base);
  expect(scoreOf(item('a', { at: NOW - 12 * H }).info, NOW, false)).toBeCloseTo(WEIGHTS.base / 2);
  expect(scoreOf(item('a', { at: NOW - 24 * H }).info, NOW, false)).toBeCloseTo(WEIGHTS.base / 4);
  expect(scoreOf(item('a', { comments: 2, reactions: 5 }).info, NOW, false)).toBe(10 + 2 * 3 + 5);
  expect(scoreOf(item('a', { official: 2 }).info, NOW, false)).toBe(10 + 100);
  expect(scoreOf(item('a', { official: 1 }).info, NOW, false)).toBe(10 + 60);
  expect(scoreOf(item('a', { kind: 'prayer', pending: true }).info, NOW, false)).toBe(10 + 40);
  // já visto: não some, só desce
  expect(scoreOf(item('a').info, NOW, true)).toBeCloseTo(10 * WEIGHTS.seen);
});

test('post novo de jovem passa na frente de post antigo; conversa viva segura um post por mais tempo', () => {
  const list = [
    item('antigo', { at: NOW - 30 * H }),
    item('novo', { at: NOW - 1 * H }),
    item('conversado', { at: NOW - 10 * H, comments: 6, reactions: 10 }),
  ];
  const score = (x) => scoreOf(x.info, NOW, false);
  expect(keys(rankSegment(list, infoOf, score))).toEqual(['conversado', 'novo', 'antigo']);
});

test('o que a pessoa já viu desce, mas continua no feed', () => {
  const list = [item('visto', { at: NOW - 1 * H }), item('novo', { at: NOW - 3 * H })];
  const seen = new Set(['visto']);
  const ranked = rankSegment(list, infoOf, (x) => scoreOf(x.info, NOW, seen.has(x.key)));
  expect(keys(ranked)).toEqual(['novo', 'visto']);
});

test('no máximo 2 seguidos do mesmo autor', () => {
  const list = ['a1', 'a2', 'a3', 'a4', 'b1', 'c1'].map((k) => ({ key: k, author: k[0] }));
  expect(keys(spreadAuthors(list, (x) => x.author))).toEqual(['a1', 'a2', 'b1', 'a3', 'a4', 'c1']);
  // só sobrou o mesmo autor: fica como está
  const same = ['a1', 'a2', 'a3'].map((k) => ({ key: k, author: 'a' }));
  expect(keys(spreadAuthors(same, (x) => x.author))).toEqual(['a1', 'a2', 'a3']);
  // anônimo não conta como autor
  const anon = ['x1', 'x2', 'x3'].map((k) => ({ key: k, author: null }));
  expect(keys(spreadAuthors(anon, (x) => x.author))).toEqual(['x1', 'x2', 'x3']);
});

test('dentro de cada tipo, o que pede ação vem antes: oração respondida nunca passa uma sem resposta', () => {
  const list = [
    item('respondida-cheia', { kind: 'prayer', author: 'p', pending: false, at: NOW - 1 * H, reactions: 50 }),
    item('sem-resposta', { kind: 'prayer', author: 'q', pending: true, at: NOW - 20 * H }),
    item('post', { at: NOW - 2 * H }),
  ];
  const ranked = keys(rankSegment(list, infoOf, (x) => scoreOf(x.info, NOW, false)));
  expect(ranked.indexOf('sem-resposta')).toBeLessThan(ranked.indexOf('respondida-cheia'));
});

test('topo: fixados primeiro e no máximo 5; o resto volta para o feed', () => {
  const cands = [
    item('lider1', { official: 1, at: NOW - 2 * H }),
    item('lider2', { official: 1, at: NOW - 30 * H }),
    item('fixado-velho', { official: 2, at: NOW - 200 * H }),
    item('lider3', { official: 1, at: NOW - 1 * H }),
    item('setor', { official: 1, at: NOW - 5 * H }),
    item('aniversario', { official: 1, at: NOW - 40 * H }),
    item('lider4', { official: 1, at: NOW - 60 * H }),
  ];
  const { top, rest } = pickTop(cands, infoOf, (x) => scoreOf(x.info, NOW, false));
  expect(top).toHaveLength(5);
  expect(keys(top)[0]).toBe('fixado-velho');
  expect(keys(top)).toEqual(['fixado-velho', 'lider3', 'lider1', 'setor', 'lider2']);
  expect(keys(rest)).toEqual(['aniversario', 'lider4']);
});
