// Os dois idiomas da Fourux no servidor: português (o texto escrito no código) e inglês (en.json).
// A chave é a própria frase em português: tr('Dados inválidos') devolve a frase no idioma de quem fez o pedido
// (o site manda-o no cabeçalho X-Idioma). Fora de um pedido, português.
// O teste api/tests/idiomas.unit.test.js falha se alguma frase ficar sem inglês.
const { AsyncLocalStorage } = require('async_hooks');
const EN = require('./en.json');

const LANGS = ['pt', 'en'];
const store = new AsyncLocalStorage();

const isLang = (value) => LANGS.includes(value);
const currentLang = () => store.getStore() || 'pt';
const locale = () => (currentLang() === 'en' ? 'en-US' : 'pt-BR');

/** Corre fn com o idioma dado (tudo o que ela chamar usa esse idioma). */
const inLang = (lang, fn) => store.run(isLang(lang) ? lang : 'pt', fn);

const has = (text) => Object.prototype.hasOwnProperty.call(EN, text);
const lookup = (text) => {
  const found = currentLang() === 'en' && has(text) ? EN[text] : text;
  // "Sair##grupo": o que vem depois de ## só distingue frases iguais com sentidos diferentes
  const mark = found.indexOf('##');
  return mark < 0 ? found : found.slice(0, mark);
};

/** A frase no idioma do pedido. {0}, {1}… são trocados pelos valores. */
const tr = (text, ...values) =>
  lookup(String(text)).replace(/\{(\d+)\}/g, (all, i) => (Number(i) < values.length ? String(values[Number(i)] ?? '') : all));

/** Marca uma frase guardada numa constante para ser traduzida depois, com trData. */
const trKey = (text) => text;

/** Texto que tanto pode ser da Fourux como escrito por alguém: traduz só o que conhece. */
const trData = (text) => (typeof text === 'string' && has(text) ? lookup(text) : text);

// Avisos: cada pessoa recebe no seu idioma, e não no de quem fez a ação.
const EACH = Symbol('perLang');

/** perLang(() => ({ title: tr(…) })): o aviso em português, que o notifier refaz para quem usa inglês. */
const perLang = (build) => Object.defineProperty(inLang('pt', build), EACH, { value: build, enumerable: false });

/** [{ ids, payload }]: as pessoas separadas pelo idioma da conta. */
const byLanguage = async (prisma, ids, payload) => {
  const build = payload && payload[EACH];
  if (!build) return [{ ids, payload }];
  let english = [];
  try {
    english = (await prisma.user.findMany({ where: { id: { in: ids }, language: 'en' }, select: { id: true } })).map((u) => u.id);
  } catch (error) {
    // Um aviso em português é melhor do que nenhum
    console.error('Falha ao ler o idioma das pessoas:', error.message);
  }
  if (!english.length) return [{ ids, payload }];
  const inEnglish = new Set(english);
  return [
    { ids: ids.filter((id) => !inEnglish.has(id)), payload },
    { ids: ids.filter((id) => inEnglish.has(id)), payload: inLang('en', build) },
  ].filter((group) => group.ids.length);
};

/** O idioma do pedido vale para tudo o que o servidor responder. */
const languageMiddleware = (req, res, next) => {
  const asked = String(req.headers['x-idioma'] || '');
  req.lang = isLang(asked) ? asked : 'pt';
  // Avisos guardados em constantes (ex.: "Muitas tentativas…"): traduzidos ao sair
  if (req.lang !== 'pt') {
    const json = res.json.bind(res);
    res.json = (body) => json(body && typeof body.message === 'string'
      ? { ...body, message: inLang(req.lang, () => trData(body.message)) }
      : body);
  }
  inLang(req.lang, () => next());
};

module.exports = { LANGS, isLang, currentLang, locale, inLang, tr, trKey, trData, perLang, byLanguage, languageMiddleware };
