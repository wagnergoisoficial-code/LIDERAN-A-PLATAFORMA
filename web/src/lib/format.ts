import { tr, trData, lang, LOCALE } from './i18n';
// Datas e textos curtos em pt-BR, iguais em toda a app

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "agora", "há 5 min", "há 3 h", "ontem", "12 de out." (com o ano se não for o atual). */
export const timeAgo = (value: string | Date) => {
  const date = new Date(value);
  const diff = Date.now() - date.getTime();
  if (diff < MINUTE) return tr('agora');
  if (diff < HOUR) return tr('há {0} min', Math.floor(diff / MINUTE));
  if (diff < DAY) return tr('há {0} h', Math.floor(diff / HOUR));
  if (diff < 2 * DAY) return tr('ontem');
  if (diff < 7 * DAY) return tr('há {0} dias', Math.floor(diff / DAY));
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
};

/** Data e hora completas, para o title (passar o rato) das datas relativas. */
export const fullDate = (value: string | Date) =>
  new Date(value).toLocaleString(LOCALE, { dateStyle: 'long', timeStyle: 'short' });

export const timeOnly = (value: string | Date) =>
  new Date(value).toLocaleTimeString(LOCALE, { hour: lang === 'en' ? 'numeric' : '2-digit', minute: '2-digit' });

/** "sáb., 8 de nov." */
export const dayLabel = (value: string | Date) =>
  new Date(value).toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' });

/** Hora se for hoje, senão dia e mês (listas de conversas). */
export const shortTime = (value: string | Date) => {
  const date = new Date(value);
  return date.toDateString() === new Date().toDateString()
    ? timeOnly(date)
    : date.toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });
};

export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export const firstName = (name?: string | null) => (name || '').trim().split(/\s+/)[0] || tr('Membro');

export const roleLabel = (role?: string) =>
  role === 'admin' ? tr('Administrador') : role === 'leader' ? tr('Líder') : role === 'guardian' ? tr('Responsável') : tr('Membro');

/** ["domingo", "quarta"] → "domingo e quarta". Os dias vêm do banco em português (as frases estão em ChurchCreate). */
export const listDays = (days?: string[] | null) => {
  const list = (days || []).map(day => trData(day));
  if (list.length <= 1) return list.join('');
  return tr('{0} e {1}', list.slice(0, -1).join(', '), list[list.length - 1]);
};

/** "US$ 20,00", "R$ 5" (decimals = 0 nos botões de valor). */
export const money = (value: number, currency = 'USD', decimals = 2) =>
  value.toLocaleString(LOCALE, { style: 'currency', currency, minimumFractionDigits: decimals, maximumFractionDigits: decimals });
