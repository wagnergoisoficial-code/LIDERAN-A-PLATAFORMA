// Os dois idiomas da Fourux: português (o texto escrito no código) e inglês (web/src/i18n/en.json).
// A chave é a própria frase em português: tr('Entrar') devolve "Entrar" ou "Log in".
// O idioma é o deste aparelho e fica fixo enquanto a página está aberta: trocar recarrega a página.
// O teste api/tests/idiomas.unit.test.js falha se alguma frase ficar sem inglês.
import { createElement, Fragment, ReactNode } from 'react';

export type Lang = 'pt' | 'en';

export const LANG_KEY = 'fourux:idioma';
// Escolhido antes de entrar na conta: ao entrar, passa para a conta
const PENDING_KEY = 'fourux:idioma:novo';

export const isLang = (value: unknown): value is Lang => value === 'pt' || value === 'en';

const stored = (): Lang | null => {
  try {
    const value = localStorage.getItem(LANG_KEY);
    return isLang(value) ? value : null;
  } catch {
    return null;
  }
};

/** Enquanto a pessoa não escolher, português. */
export const lang: Lang = (typeof window !== 'undefined' && stored()) || 'pt';
export const LOCALE = lang === 'en' ? 'en-US' : 'pt-BR';

let dictionary: Record<string, string> = {};

/** Carrega o inglês antes das páginas (app/spa.tsx). Sem rede, a Fourux abre em português. */
export const prepareLanguage = async () => {
  document.documentElement.lang = LOCALE;
  if (lang !== 'en') return;
  const load = () => import('../i18n/en.json').then((file) => file.default as Record<string, string>);
  try {
    dictionary = await load().catch(load);
  } catch (error) {
    console.error('Não foi possível carregar o inglês:', error);
  }
};

const missing = new Set<string>();
const lookup = (text: string) => {
  let found = text;
  if (lang === 'en') {
    if (Object.prototype.hasOwnProperty.call(dictionary, text)) found = dictionary[text];
    else if (process.env.NODE_ENV !== 'production' && !missing.has(text)) {
      missing.add(text);
      console.warn('[idioma] sem inglês:', text);
    }
  }
  // "Sair##grupo": o que vem depois de ## só distingue frases iguais com sentidos diferentes
  const mark = found.indexOf('##');
  return mark < 0 ? found : found.slice(0, mark);
};

/** A frase no idioma da pessoa. {0}, {1}… são trocados pelos valores. */
export const tr = (text: string, ...values: unknown[]): string =>
  lookup(text).replace(/\{(\d+)\}/g, (all, i) => (Number(i) < values.length ? String(values[Number(i)] ?? '') : all));

/** Como tr, mas os valores podem ser elementos: trx('Peça um {0}.', <strong>…</strong>) */
export const trx = (text: string, ...values: ReactNode[]): ReactNode =>
  createElement(Fragment, null, ...lookup(text).split(/(\{\d+\})/).map((part) => {
    const slot = /^\{(\d+)\}$/.exec(part);
    return slot ? values[Number(slot[1])] : part;
  }));

/** Marca uma frase guardada numa constante para ser traduzida depois, com trData. */
export const trKey = <T extends string>(text: T): T => text;

/** Texto que tanto pode ser da Fourux como escrito por alguém: traduz só o que conhece. */
export const trData = (text?: string | null): string =>
  text && lang === 'en' && Object.prototype.hasOwnProperty.call(dictionary, text) ? lookup(text) : text || '';

/** Guarda o idioma neste aparelho e recarrega a página nele. */
export const switchLanguage = (next: Lang, { pending = false } = {}) => {
  try {
    localStorage.setItem(LANG_KEY, next);
    if (pending) localStorage.setItem(PENDING_KEY, next);
    else localStorage.removeItem(PENDING_KEY);
  } catch { /* sem armazenamento */ }
  // Só recarrega se a escolha ficou mesmo guardada (senão a página ficaria a recarregar sem parar).
  // Espera um instante: quem acabou de entrar ainda está a mudar de página.
  if (next !== lang && stored() === next) window.setTimeout(() => window.location.reload(), 0);
};

/** A escolha feita antes de entrar, uma só vez. */
export const takePendingLanguage = (): Lang | null => {
  try {
    const value = localStorage.getItem(PENDING_KEY);
    localStorage.removeItem(PENDING_KEY);
    return isLang(value) ? value : null;
  } catch {
    return null;
  }
};
