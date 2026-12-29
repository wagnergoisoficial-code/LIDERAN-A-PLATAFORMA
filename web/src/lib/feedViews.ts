import { useEffect, useRef } from 'react';
import { sendFeedViews } from '../services/api';

// Visualizações do feed: um item conta como visto quando fica pelo menos 60% na tela por 0,7 s
// (ou, se for mais alto do que a tela, quando ocupa 60% dela).
// Cada item vai uma vez por sessão; os envios saem em lotes a cada 4 s (e ao sair da Fourux).
// Sem rede, ou com o servidor ocupado, o lote volta para a fila e tenta de novo.
const SEEN_RATIO = 0.6;
const DWELL_MS = 700;
const FLUSH_MS = 4000;
const RETRY_MS = 15000;
const BATCH = 50;
// Avisa a cada 10% para também apanhar os itens mais altos do que a tela
const STEPS = Array.from({ length: 11 }, (_, i) => i / 10);

const sent = new Set<string>();
let queue: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

const schedule = (ms: number) => { if (!timer) timer = setTimeout(flush, ms); };

const flush = () => {
  if (timer) { clearTimeout(timer); timer = null; }
  while (queue.length) {
    const keys = queue.splice(0, BATCH);
    sendFeedViews(keys.map((key) => {
      const i = key.indexOf(':');
      return { kind: key.slice(0, i), id: key.slice(i + 1) };
    })).then((ok) => {
      if (ok) return;
      queue.push(...keys);
      schedule(RETRY_MS);
    });
  }
};

const enqueue = (key: string) => {
  if (sent.has(key) || !key.includes(':')) return;
  sent.add(key);
  queue.push(key);
  schedule(FLUSH_MS);
};

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', flush);
}

/** Este item está mesmo à vista? */
export const isInView = (entry: Pick<IntersectionObserverEntry, 'isIntersecting' | 'intersectionRatio' | 'intersectionRect' | 'rootBounds'>) => {
  if (!entry.isIntersecting) return false;
  if (entry.intersectionRatio >= SEEN_RATIO) return true;
  const screen = entry.rootBounds?.height || window.innerHeight;
  return entry.intersectionRect.height >= screen * SEEN_RATIO;
};

/**
 * Observa os filhos com data-feed-key dentro do contêiner; refaz a observação quando keys muda.
 * keys tem de ficar vazio enquanto os itens ainda não estão na página (a carregar): só o que já lá está é observado.
 */
export const useFeedViews = (container: React.RefObject<HTMLElement | null>, keys: string) => {
  const pending = useRef(new Map<Element, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const root = container.current;
    if (!keys || !root || typeof IntersectionObserver === 'undefined') return;
    const waiting = pending.current;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const key = (entry.target as HTMLElement).dataset.feedKey || '';
        if (isInView(entry)) {
          if (!waiting.has(entry.target) && !sent.has(key)) {
            waiting.set(entry.target, setTimeout(() => {
              waiting.delete(entry.target);
              if (entry.target.isConnected) enqueue(key);
            }, DWELL_MS));
          }
        } else if (waiting.has(entry.target)) {
          clearTimeout(waiting.get(entry.target)!);
          waiting.delete(entry.target);
        }
      });
    }, { threshold: STEPS });
    root.querySelectorAll<HTMLElement>('[data-feed-key]').forEach((el) => { if (!sent.has(el.dataset.feedKey || '')) io.observe(el); });
    // Os 0,7 s já em contagem continuam: chegar uma página nova não faz perder o item que está na tela
    // (a observação nova diz logo o que ainda está à vista e o que já saiu)
    return () => io.disconnect();
  }, [container, keys]);
  // Só ao sair do feed é que a contagem pára
  useEffect(() => {
    const waiting = pending.current;
    return () => { waiting.forEach((t) => clearTimeout(t)); waiting.clear(); };
  }, []);
};

/** A pessoa abriu o devocional (não só passou por ele): grava já, para o cartão "Meu dia" sumir em qualquer aparelho. */
const OPENED = 'devotional_open';
export const markDevotionalOpened = (id: string) => { enqueue(`${OPENED}:${id}`); flush(); };
export const devotionalOpened = (id: string, seen: Set<string> | null) => sent.has(`${OPENED}:${id}`) || !!seen?.has(`${OPENED}:${id}`);
