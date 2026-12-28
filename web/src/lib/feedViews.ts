import { useEffect, useRef } from 'react';
import { sendFeedViews } from '../services/api';

// Visualizações do feed: um item conta como visto quando fica pelo menos 60% na tela por 0,7 s.
// Cada item vai uma vez por sessão; os envios saem em lotes a cada 4 s (e ao sair da Fourux).
const SEEN_RATIO = 0.6;
const DWELL_MS = 700;
const FLUSH_MS = 4000;
const BATCH = 50;

const sent = new Set<string>();
let queue: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

const flush = () => {
  if (timer) { clearTimeout(timer); timer = null; }
  while (queue.length) {
    const batch = queue.splice(0, BATCH).map((key) => {
      const i = key.indexOf(':');
      return { kind: key.slice(0, i), id: key.slice(i + 1) };
    });
    sendFeedViews(batch);
  }
};

const enqueue = (key: string) => {
  if (sent.has(key) || !key.includes(':')) return;
  sent.add(key);
  queue.push(key);
  if (!timer) timer = setTimeout(flush, FLUSH_MS);
};

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', flush);
}

/** Observa os filhos com data-feed-key dentro do contêiner; refaz a observação quando a lista muda. */
export const useFeedViews = (container: React.RefObject<HTMLElement | null>, keys: string) => {
  const pending = useRef(new Map<Element, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const root = container.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;
    const waiting = pending.current;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const key = (entry.target as HTMLElement).dataset.feedKey || '';
        if (entry.isIntersecting && entry.intersectionRatio >= SEEN_RATIO) {
          if (!waiting.has(entry.target) && !sent.has(key)) {
            waiting.set(entry.target, setTimeout(() => { waiting.delete(entry.target); enqueue(key); }, DWELL_MS));
          }
        } else if (waiting.has(entry.target)) {
          clearTimeout(waiting.get(entry.target)!);
          waiting.delete(entry.target);
        }
      });
    }, { threshold: [0, SEEN_RATIO, 1] });
    root.querySelectorAll<HTMLElement>('[data-feed-key]').forEach((el) => { if (!sent.has(el.dataset.feedKey || '')) io.observe(el); });
    return () => {
      io.disconnect();
      waiting.forEach((t) => clearTimeout(t));
      waiting.clear();
    };
  }, [container, keys]);
};

/** Só para os testes */
export const __feedViewsForTests = { sent, flush, enqueue, get queue() { return queue; } };
