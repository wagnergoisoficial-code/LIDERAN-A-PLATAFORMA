// A lista de Jogos: Conquista de Canaã está aberta a todos, e o cartão diz quando vale pontos (treinar sozinho não dá pontos)
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const web = (file) => fs.readFileSync(path.join(__dirname, '../../web/src', file), 'utf8');
const { outputText } = ts.transpileModule(web('games/index.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 } });
const mod = { exports: {} };
new Function('module', 'exports', 'require', outputText)(mod, mod.exports, () => ({ tr: (s) => s }));
const { GAMES } = mod.exports;

test('todo jovem vê os três jogos: nenhum está em teste', () => {
  expect(GAMES.filter((g) => !g.testing).map((g) => g.id)).toEqual(['quiz', 'duelo', 'canaa']);
});
test('o cartão de Canaã diz que os pontos são da semana entre igrejas, nos dois idiomas', () => {
  const { points } = GAMES.find((g) => g.id === 'canaa');
  expect(points).toBe('Na semana entre igrejas: 5 pontos por noite');
  expect(JSON.parse(web('i18n/en.json'))[points]).toMatch(/church/);
});
