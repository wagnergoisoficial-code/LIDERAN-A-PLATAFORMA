// Gera public/jogos/duelo/perguntas.js e perguntas.en.js a partir de api/src/modules/games/duel-questions.js e .en.js.
// O jogo "no mesmo celular" roda sem servidor e precisa das respostas no aparelho; elas vão codificadas
// só para não aparecerem para quem abrir o ficheiro (no duelo ao vivo, que vale pontos, nunca saem do servidor).
//   node api/scripts/duelo-perguntas.js          → (re)gera os ficheiros
//   node api/scripts/duelo-perguntas.js --check  → falha se algum estiver desatualizado
const fs = require('fs');
const path = require('path');

const encoded = (bank) => `JSON.parse(new TextDecoder().decode(Uint8Array.from(atob('${Buffer.from(JSON.stringify(bank)).toString('base64')}'), (c) => c.charCodeAt(0))));`;
const HEADER = '// GERADO por api/scripts/duelo-perguntas.js — não editar à mão.';
const FILES = {
  'perguntas.js': `${HEADER}
window.PERGUNTAS = ${encoded(require('../src/modules/games/duel-questions'))}
`,
  // Carregado depois do português: só troca as perguntas de quem usa a Fourux em inglês
  'perguntas.en.js': `${HEADER}
if (window.IDIOMA === 'en') window.PERGUNTAS = ${encoded(require('../src/modules/games/duel-questions.en'))}
`,
};

for (const [name, output] of Object.entries(FILES)) {
  const target = path.join(__dirname, '..', '..', 'public', 'jogos', 'duelo', name);
  if (!process.argv.includes('--check')) {
    fs.writeFileSync(target, output);
    console.log(`Gerado public/jogos/duelo/${name}`);
  } else if (fs.existsSync(target) && fs.readFileSync(target, 'utf8') === output) {
    console.log(`public/jogos/duelo/${name} está atualizado`);
  } else {
    console.error(`public/jogos/duelo/${name} está desatualizado. Rode: node api/scripts/duelo-perguntas.js`);
    process.exitCode = 1;
  }
}
