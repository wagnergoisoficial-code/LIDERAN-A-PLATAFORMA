import UIkit from 'uikit';
import { api } from '../services/api';
import { tr } from './i18n';

// Aviso "+3 pontos": depois de cada ação na Fourux (e ao voltar ao app), confere o total do mês.
// Se subiu, mostra quanto ganhou e por quê. A primeira vez só guarda o total, sem aviso.
export const MUTATION_EVENT = 'fourux:mutated';

// Ações que nunca dão pontos (não precisam de conferir) e as que já mostram o seu próprio aviso
const SKIP = ['/points/me', '/chat', '/conversations', '/stories', '/push', '/notifications', '/radio', '/auth'];
const OWN_NOTICE = ['/points/bible', '/engage/live/claim'];

interface Base { month: string; total: number; at: string }
interface Recent { label: string; points: number; at: string }

let owner = '';
let timer: number | undefined;
let silentNext = false;
let lastFocusCheck = 0;

const key = () => `fourux:pontos:${owner}`;
const read = (): Base | null => {
  try { return JSON.parse(localStorage.getItem(key()) || 'null'); } catch { return null; }
};
const save = (b: Base) => {
  try { localStorage.setItem(key(), JSON.stringify(b)); } catch { /* sem armazenamento: só não avisa */ }
};

const check = async (silent: boolean) => {
  if (!owner) return;
  const who = owner;
  let data: { month: string; total: number; congregation: string | null; recent: Recent[] } | undefined;
  try {
    data = (await api.getMyPoints())?.data;
  } catch {
    return;
  }
  if (!data || who !== owner) return;
  const base = read();
  const now: Base = { month: data.month, total: data.total, at: new Date().toISOString() };
  // Total novo, outro mês ou campeonato zerado: só guarda
  if (!base || base.month !== data.month || data.total <= base.total) {
    save(base && base.month === data.month && data.total === base.total ? { ...base } : now);
    return;
  }
  save(now);
  window.dispatchEvent(new Event('fourux-points'));
  if (silent) return;
  const gained = data.total - base.total;
  const fresh = (data.recent || []).filter(r => r.at > base.at);
  const why = fresh.length === 1 ? fresh[0].label : fresh.length > 1 ? tr('{0} e mais', fresh[0].label) : '';
  const to = data.congregation ? tr('para você e para a {0}', data.congregation) : tr('para você');
  UIkit.notification({
    message: `<span class="points-toast"><strong>+${gained} ${gained === 1 ? tr('ponto') : tr('pontos')}</strong> ${to}!${why ? `<span>${why}</span>` : ''}</span>`,
    status: 'success', pos: 'top-right', timeout: 4500,
  });
};

const schedule = (silent: boolean) => {
  silentNext = silentNext || silent;
  window.clearTimeout(timer);
  // Espera o servidor terminar de dar os pontos (algumas ações dão depois da resposta)
  timer = window.setTimeout(() => { const s = silentNext; silentNext = false; check(s); }, 900);
};

/** Liga o aviso para a pessoa que entrou. Devolve a função que desliga. */
export const startPointsWatch = (userId: string) => {
  owner = userId;
  const onMutation = (e: Event) => {
    const path = String((e as CustomEvent).detail?.path || '');
    if (SKIP.some(p => path.startsWith(p))) return;
    schedule(OWN_NOTICE.some(p => path.startsWith(p)));
  };
  // Pontos que chegam por outra pessoa (presença marcada, Chama Viva da dupla): avisa ao voltar ao app
  const onFocus = () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastFocusCheck < 60000) return;
    lastFocusCheck = Date.now();
    schedule(false);
  };
  window.addEventListener(MUTATION_EVENT, onMutation);
  document.addEventListener('visibilitychange', onFocus);
  lastFocusCheck = Date.now();
  check(false);
  return () => {
    window.removeEventListener(MUTATION_EVENT, onMutation);
    document.removeEventListener('visibilitychange', onFocus);
    window.clearTimeout(timer);
    if (owner === userId) owner = '';
  };
};
