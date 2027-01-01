// Depois de "Hoje" e dos vídeos, o feed é das pessoas; os outros cartões (placar, versículo, árvore, rádio…) entram
// no meio das publicações, cada grupo depois de um certo número delas.

/** Um grupo de cartões e quantas publicações vêm antes dele. */
export interface FeedSlot<T> { after: number; card: T }

/** Junta os cartões às publicações. Com poucas publicações, os que sobram ficam todos no fim: nenhum some. */
export const weave = <I, C>(items: I[], slots: FeedSlot<C>[]): ({ item: I } | { card: C })[] => {
  const waiting = slots.slice().sort((a, b) => a.after - b.after);
  const out: ({ item: I } | { card: C })[] = [];
  items.forEach((item, i) => {
    out.push({ item });
    while (waiting.length && waiting[0].after <= i + 1) out.push({ card: waiting.shift()!.card });
  });
  waiting.forEach(slot => out.push({ card: slot.card }));
  return out;
};
