// Confere os dois idiomas da Fourux, lendo o código:
//   1. toda frase marcada com tr, trx ou trKey tem inglês, com os mesmos {0}, {1}…
//   2. nenhuma frase visível ficou sem marca (senão apareceria em português para quem usa inglês)
//   3. o inglês não guarda frases que o código já não usa
// Uso: node api/scripts/idiomas.js [--faltam] (o teste tests/idiomas.unit.test.js corre o mesmo).
// Uma frase que deve mesmo ficar em português leva o comentário "idioma-ok" na linha dela ou na de cima.
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const ROOT = path.join(__dirname, '..', '..');

// Cada parte: onde está o código e onde está o inglês dela
const PARTS = {
  site: { dirs: ['web/src', 'app'], ext: /\.tsx?$/, dictionary: 'web/src/i18n/en.json', skip: [/web\/src\/lib\/i18n\.ts$/] },
  servidor: {
    dirs: ['api/src'], ext: /\.js$/, dictionary: 'api/src/shared/i18n/en.json',
    // Os bancos de perguntas têm o seu próprio inglês (ficheiros .en.js, com testes próprios)
    skip: [/shared\/i18n\//, /config\//, /-questions(\.en)?\.js$/, /-bank(\.en)?\.js$/],
  },
};

const LETTERS = /[A-Za-zÀ-ÿ]{2,}/;
const ACCENTS = /[ãõáéíóúâêôàçÃÕÁÉÍÓÚÂÊÔÀÇ]/;
const PORTUGUESE = /\b(de|do|da|dos|das|para|com|sem|não|nao|seu|sua|você|uma|um|os|as|por|que|esta|este|foi|mais|todos|hoje|ainda|em|no|na|ao|ou|já|ver|abrir)\b/i;
// Nomes próprios e siglas, iguais nas duas línguas
const NEUTRAL = /^(fourux|whatsapp|instagram|facebook|youtube|tiktok|spotify|pix|zelle|cash app|venmo|paypal|google|pdf|qr|ok|deezer|zoom|status|link)$/i;
const VISIBLE_ATTRIBUTES = /^(placeholder|title|alt|label|aria-label|aria-description|aria-valuetext|subtitle|hint|empty|message|description|text|note|caption|heading|confirmLabel|actionLabel)$/;

const MARKS = /^(tr|trx|trKey)$/;

const walk = (dir, ext, out = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, ext, out);
    else if (ext.test(entry.name)) out.push(full);
  }
  return out;
};

const readsAsPortuguese = (text) => {
  const clean = text.trim();
  if (!LETTERS.test(clean) || NEUTRAL.test(clean)) return false;
  if (/^(https?:|\/|#|\.|--|data:|blob:|var\(|url\()/.test(clean)) return false;
  if (ACCENTS.test(clean)) return true;
  return / /.test(clean) && PORTUGUESE.test(clean) && !/^[a-z-]+( [a-z-]+)*$/.test(clean);
};

/** { keys: Map(frase → onde), loose: [onde: frase] } de um ficheiro */
const inspect = (file, source) => {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : file.endsWith('.ts') ? ts.ScriptKind.TS : ts.ScriptKind.JS);
  const lines = source.split('\n');
  const keys = new Map();
  const loose = [];
  const lineOf = (node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line;
  const where = (node) => `${path.relative(ROOT, file)}:${lineOf(node) + 1}`;
  const allowed = (node) => [lineOf(node), lineOf(node) - 1].some((i) => (lines[i] || '').includes('idioma-ok'));
  const flag = (node, text) => { if (!allowed(node)) loose.push(`${where(node)}: ${text.trim().slice(0, 100)}`); };

  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node) || ts.isInterfaceDeclaration(node)) return;
    if (ts.isCallExpression(node)) {
      const name = node.expression.getText(sf);
      if (MARKS.test(name)) {
        // trKey aceita também cond ? 'a' : 'b'; tr precisa da frase escrita ali mesmo
        const [first, ...rest] = node.arguments;
        const collect = (n) => {
          if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) keys.set(n.text, where(n));
          else if (ts.isConditionalExpression(n)) { collect(n.whenTrue); collect(n.whenFalse); }
          else if (ts.isParenthesizedExpression(n)) collect(n.expression);
          else loose.push(`${where(node)}: ${name}() precisa da frase escrita no lugar (para textos guardados, trData)`);
        };
        if (first) collect(first);
        rest.forEach(visit);
        return;
      }
      // Registos do servidor e do navegador não são para as pessoas
      if (/^console\./.test(name) || name === 'require') return;
    }
    if (ts.isTaggedTemplateExpression(node)) return;
    if (ts.isJsxText(node)) {
      if (LETTERS.test(node.text) && !NEUTRAL.test(node.text.trim())) flag(node, node.text);
    } else if (ts.isJsxAttribute(node) && node.initializer && ts.isStringLiteral(node.initializer)) {
      const text = node.initializer.text;
      if (VISIBLE_ATTRIBUTES.test(node.name.getText(sf)) ? LETTERS.test(text) && !NEUTRAL.test(text) : readsAsPortuguese(text)) flag(node, text);
      return;
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (!(ts.isPropertyAssignment(node.parent) && node.parent.name === node) && readsAsPortuguese(node.text)) flag(node, node.text);
    } else if (ts.isTemplateExpression(node)) {
      const text = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join('…');
      if (readsAsPortuguese(text.replace(/…/g, ' '))) flag(node, text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return { keys, loose };
};

const slots = (text) => (text.match(/\{\d+\}/g) || []).sort().join();

/** Os problemas de uma parte: { missing, loose, orphans, slots, same } */
const check = (part) => {
  const { dirs, ext, dictionary, skip } = PARTS[part];
  const english = JSON.parse(fs.readFileSync(path.join(ROOT, dictionary), 'utf8'));
  const keys = new Map();
  const loose = [];
  for (const dir of dirs) {
    for (const file of walk(path.join(ROOT, dir), ext)) {
      if (skip.some((re) => re.test(file))) continue;
      const found = inspect(file, fs.readFileSync(file, 'utf8'));
      found.keys.forEach((at, key) => { if (!keys.has(key)) keys.set(key, at); });
      loose.push(...found.loose);
    }
  }
  const has = (key) => typeof english[key] === 'string' && english[key].trim() !== '';
  return {
    keys,
    missing: [...keys].filter(([key]) => !has(key)).map(([key, at]) => `${at}: ${key}`),
    slots: [...keys].filter(([key]) => has(key) && slots(key) !== slots(english[key])).map(([key, at]) => `${at}: ${key} → ${english[key]}`),
    // Acentos portugueses no inglês: sinal de frase esquecida (nomes próprios levam "idioma-ok" no fim da chave ## )
    accents: [...keys].filter(([key]) => has(key) && /[ãõçÃÕÇ]/.test(english[key])).map(([key, at]) => `${at}: ${english[key]}`),
    orphans: Object.keys(english).filter((key) => !keys.has(key)),
    loose,
  };
};

module.exports = { PARTS, check, inspect, readsAsPortuguese };

if (require.main === module) {
  let bad = 0;
  for (const part of Object.keys(PARTS)) {
    const result = check(part);
    console.log(`${part}: ${result.keys.size} frases`);
    for (const [name, list] of Object.entries(result)) {
      if (name === 'keys' || !list.length) continue;
      bad += list.length;
      console.log(`  ${name}: ${list.length}`);
      if (process.argv.includes('--faltam')) list.forEach((item) => console.log(`    ${item}`));
    }
  }
  process.exitCode = bad ? 1 : 0;
}
