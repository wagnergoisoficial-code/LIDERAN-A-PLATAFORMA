// O feed começa pelo conteúdo das pessoas; os cartões (placar, desafio, Chama Viva, pergunta do dia…) entram
// no meio dele, cada grupo depois de um certo número de publicações.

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
