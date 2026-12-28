import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import { tr, trData, lang } from './i18n';

// Rádio Fourux: um só tocador para a plataforma inteira, para a música não parar ao trocar de página
// "para a mocidade" ou "a mocidade": sempre lido como "para …"
export const forWho = (d: string) => ((lang === 'en' ? /^(para|for|to)\s/i : /^para\s/i).test(d.trim()) ? d.trim() : tr('para {0}', d.trim()));

export interface RadioConfig { name: string; streamUrl: string | null; live: boolean }
type State = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

interface RadioContextValue {
  config: RadioConfig | null;
  state: State;
  // O mini tocador aparece depois de a pessoa tocar em "Ouvir agora", até ela fechar
  open: boolean;
  toggle: () => void;
  close: () => void;
  reload: () => void;
}

const RadioContext = createContext<RadioContextValue>({
  config: null, state: 'idle', open: false, toggle: () => {}, close: () => {}, reload: () => {},
});
export const useRadio = () => useContext(RadioContext);

export const RadioProvider: React.FC<{ enabled: boolean; children: React.ReactNode }> = ({ enabled, children }) => {
  const [config, setConfig] = useState<RadioConfig | null>(null);
  const [state, setState] = useState<State>('idle');
  const [open, setOpen] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);

  const reload = useCallback(() => {
    if (!enabled) return;
    api.getRadio().then(res => setConfig(res.data || null)).catch(() => setConfig(null));
  }, [enabled]);
  useEffect(() => { reload(); }, [reload]);

  const player = () => {
    if (!audio.current) {
      const el = new Audio();
      el.preload = 'none';
      el.addEventListener('playing', () => setState('playing'));
      el.addEventListener('waiting', () => setState(s => (s === 'paused' ? s : 'loading')));
      el.addEventListener('error', () => { if (el.getAttribute('src')) setState('error'); });
      // Pausa pelos controles da tela de bloqueio ou fim da transmissão
      el.addEventListener('pause', () => { if (el.getAttribute('src')) setState(s => (s === 'playing' ? 'paused' : s)); });
      el.addEventListener('ended', () => setState('paused'));
      audio.current = el;
    }
    return audio.current;
  };

  // Parar de verdade: sem a fonte, o navegador deixa de baixar a transmissão
  const halt = (next: State) => {
    const el = audio.current;
    if (el) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    setState(next);
  };

  const toggle = () => {
    if (!config?.streamUrl) return;
    if (state === 'playing' || state === 'loading') {
      halt('paused');
      return;
    }
    const el = player();
    setOpen(true);
    setState('loading');
    // Ao vivo: cada vez que volta, pega a transmissão do ponto atual
    el.src = config.streamUrl;
    el.play().catch(() => setState('error'));
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: trData(config.name) || tr('Rádio Fourux'), artist: tr('Ao vivo'),
          artwork: [{ src: '/icons/icon-512.png?v=2', sizes: '512x512', type: 'image/png' }],
        });
      } catch { /* sem controles na tela de bloqueio */ }
    }
  };

  const close = () => {
    halt('idle');
    setOpen(false);
  };

  // A rádio desligada pelo administrador para o tocador
  useEffect(() => {
    if (config && !config.streamUrl && audio.current) close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);
  useEffect(() => () => { audio.current?.pause(); }, []);

  return (
    <RadioContext.Provider value={{ config, state, open, toggle, close, reload }}>
      {children}
    </RadioContext.Provider>
  );
};
