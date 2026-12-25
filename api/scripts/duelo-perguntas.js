// Gera public/jogos/duelo/perguntas.js a partir de api/src/modules/games/duel-questions.js.
// O jogo "no mesmo celular" roda sem servidor e precisa das respostas no aparelho; elas vão codificadas
// só para não aparecerem para quem abrir o ficheiro (no duelo ao vivo, que vale pontos, nunca saem do servidor).
//   node api/scripts/duelo-perguntas.js          → (re)gera o ficheiro
//   node api/scripts/duelo-perguntas.js --check  → falha se estiver desatualizado
const fs = require('fs');
const path = require('path');

const target = path.join(__dirname, '..', '..', 'public', 'jogos', 'duelo', 'perguntas.js');
const bank = require('../src/modules/games/duel-questions');

const output = `// GERADO por api/scripts/duelo-perguntas.js — não editar à mão.
window.PERGUNTAS = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob('${Buffer.from(JSON.stringify(bank)).toString('base64')}'), (c) => c.charCodeAt(0))));
`;

if (process.argv.includes('--check')) {
  if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== output) {
    console.error('public/jogos/duelo/perguntas.js está desatualizado. Rode: node api/scripts/duelo-perguntas.js');
    process.exit(1);
  }
  console.log('public/jogos/duelo/perguntas.js está atualizado');
} else {
  fs.writeFileSync(target, output);
  console.log('Gerado public/jogos/duelo/perguntas.js');
}
