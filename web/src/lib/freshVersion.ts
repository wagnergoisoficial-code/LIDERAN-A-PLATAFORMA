// A Fourux fica aberta dias no celular (aba ou ícone na tela de início) e uma página aberta não muda sozinha
// quando sai uma versão nova. Ao voltar ao app ou entrar no feed, confere a versão do servidor; se mudou, recarrega.
// Só no feed e só com nada a meio (janela aberta, texto escrito, som a tocar): ninguém perde o que estava a fazer.
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../services/api';
import { useRadio } from './radio';

// A versão com que esta página abriu; null enquanto o servidor não respondeu
let opened: string | null = null;
let asking = false;

/** Há alguma coisa a meio que recarregar faria perder? */
export const isBusy = (doc: Document) =>
  !!doc.querySelector('[role="dialog"], [role="alertdialog"]')
  || [...doc.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('textarea, input[type="text"], input[type="search"], input:not([type])')].some(el => el.value.trim() !== '')
  // O iPhone pausa o vídeo quando a pessoa sai: a meio conta como a ver, para ela não perder o ponto
  || [...doc.querySelectorAll<HTMLMediaElement>('audio, video')].some(el => !el.muted && !el.ended && (!el.paused || el.currentTime > 0))
  // Vídeo do YouTube no feed: só existe depois de a pessoa tocar em "ver"
  || !!doc.querySelector('.post-video iframe');

/** Pergunta a versão ao servidor. true só quando mudou desde que a página abriu. */
export const versionChanged = async (ask: () => Promise<{ data?: { version?: string | null } }> = api.getVersion) => {
  const version = (await ask()).data?.version || null;
  if (!version) return false;
  opened ??= version;
  return version !== opened;
};

/** Sem nada na tela; fica dentro do tocador da rádio, para nunca cortar a música. */
export const FreshVersion = () => {
  const { pathname } = useLocation();
  const { state: radio } = useRadio();
  const now = useRef({ pathname, radio });
  now.current = { pathname, radio };

  useEffect(() => {
    const check = async () => {
      if (asking || document.visibilityState !== 'visible') return;
      asking = true;
      try {
        const changed = await versionChanged();
        const { pathname: page, radio: sound } = now.current;
        if (changed && page === '/' && document.visibilityState === 'visible' && sound !== 'playing' && sound !== 'loading' && !isBusy(document)) window.location.reload();
      } catch { /* sem rede: confere na próxima vez */ } finally {
        asking = false;
      }
    };
    check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('pageshow', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('pageshow', check);
    };
  }, [pathname]);
  return null;
};
