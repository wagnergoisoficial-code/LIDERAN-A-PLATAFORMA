import { api } from '../services/api';
import { tr } from './i18n';

// Notificações no celular (Web Push). No iPhone só funcionam com a Fourux na tela de início (iOS 16.4 ou mais novo).

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && tr('Notification') in window;

export const isIOS = () =>
  typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

// Aberta pelo ícone da tela de início
export const isStandalone = () =>
  typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true);

const toKey = (base64: string) => {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  return Uint8Array.from(raw, c => c.charCodeAt(0));
};

const registration = () => navigator.serviceWorker.register('/sw.js', { scope: '/' }).then(() => navigator.serviceWorker.ready);

/** Pede a permissão (precisa de um toque) e guarda o aparelho na conta. */
export const enablePush = async (): Promise<boolean> => {
  if (!pushSupported()) return false;
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return false;
  await savePush();
  // Um aviso de teste na hora, para a pessoa ver que funcionou
  api.testPush().catch(() => {});
  return true;
};

/** Com a permissão já dada: garante que este aparelho está na conta de quem entrou. */
export const savePush = async () => {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const res = await api.getPushPublicKey();
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(res.data.publicKey) });
  }
  await api.subscribePush(sub.toJSON());
};

/** Ao sair da conta: este aparelho deixa de receber as notificações dela. */
export const forgetPush = async () => {
  try {
    if (!pushSupported()) return;
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) await api.unsubscribePush(sub.endpoint);
  } catch {
    // Sem rede ao sair: o servidor apaga o aparelho quando ele deixar de valer
  }
};
