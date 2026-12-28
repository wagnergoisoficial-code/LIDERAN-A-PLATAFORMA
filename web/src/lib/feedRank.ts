// Algoritmo do feed v1: uma nota de relevância para cada item.
//
// Nota = (base + oficial + ação pendente + conversa) × frescor × (já visto?)
//   oficial:   fixado 100; liderança, setor ou aniversário recente 60
//   pendente:  oração sem resposta, enquete aberta, encontro que ainda vai acontecer: 40
//   conversa:  comentários × 3 + reações × 1 (orações por um pedido, votos e confirmações contam como reação)
//   frescor:   a nota cai pela metade a cada 12 horas desde a publicação
//   visto:     o que a pessoa já viu vale 35% (não some, só desce)
// Freios: topo com no máximo 5 itens; no máximo 2 seguidos do mesmo autor; dentro de cada tipo, o que pede
// ação vem antes do resto (orações sem resposta, enquetes abertas e encontros futuros primeiro).

export type RankKind = 'post' | 'prayer' | 'video' | 'poll' | 'event';

export interface RankInfo {
  kind: RankKind;
  at: number;                 // quando foi publicado (ms)
  author: string | null;      // para não repetir o mesmo autor; null = anônimo
  official: 0 | 1 | 2;        // 2 = fixado; 1 = liderança, setor ou aniversário recente
  pending: boolean | null;    // null: o tipo não tem "ação pendente" (publicação, vídeo)
  comments: number;
  reactions: number;
}

export const WEIGHTS = {
  base: 10,
  pinned: 100,
  official: 60,
  pending: 40,
  comment: 3,
  reaction: 1,
  halfLifeHours: 12,
  seen: 0.35,
  topLimit: 5,
  sameAuthorRun: 2,
};

const HOUR = 60 * 60 * 1000;

export const scoreOf = (info: RankInfo, now: number, seen: boolean) => {
  const official = info.official === 2 ? WEIGHTS.pinned : info.official === 1 ? WEIGHTS.official : 0;
  const pending = info.pending ? WEIGHTS.pending : 0;
  const talk = Math.max(0, info.comments) * WEIGHTS.comment + Math.max(0, info.reactions) * WEIGHTS.reaction;
  const ageHours = Math.max(0, (now - info.at) / HOUR);
  const fresh = Math.pow(0.5, ageHours / WEIGHTS.halfLifeHours);
  return (WEIGHTS.base + official + pending + talk) * fresh * (seen ? WEIGHTS.seen : 1);
};

/** No máximo `max` itens seguidos do mesmo autor: o excedente troca de lugar com o próximo de outro autor. */
export const spreadAuthors = <T>(list: T[], authorOf: (t: T) => string | null, max = WEIGHTS.sameAuthorRun): T[] => {
  const out = list.slice();
  for (let i = max; i < out.length; i++) {
    const a = authorOf(out[i]);
    if (!a) continue;
    let run = true;
    for (let k = 1; k <= max; k++) if (authorOf(out[i - k]) !== a) { run = false; break; }
    if (!run) continue;
    const j = out.findIndex((t, idx) => idx > i && authorOf(t) !== a);
    if (j < 0) break; // só sobrou o mesmo autor: fica como está
    const [moved] = out.splice(j, 1);
    out.splice(i, 0, moved);
  }
  return out;
};

/** Ordena um trecho do feed pela nota, respeitando "o que pede ação vem primeiro" dentro de cada tipo. */
export const rankSegment = <T>(items: T[], infoOf: (t: T) => RankInfo, scoreFor: (t: T) => number): T[] => {
  const scored = items.map((t) => ({ t, info: infoOf(t), score: scoreFor(t) }));
  // Dentro de cada tipo com ação pendente, nada resolvido passa à frente de um pendente
  const lowestPending = new Map<RankKind, number>();
  scored.forEach((s) => {
    if (s.info.pending === true) lowestPending.set(s.info.kind, Math.min(lowestPending.get(s.info.kind) ?? Infinity, s.score));
  });
  scored.forEach((s) => {
    const floor = lowestPending.get(s.info.kind);
    if (s.info.pending === false && floor !== undefined && s.score >= floor) s.score = floor * 0.999;
  });
  scored.sort((a, b) => b.score - a.score || b.info.at - a.info.at);
  return spreadAuthors(scored, (s) => s.info.author).map((s) => s.t);
};

/** Topo do feed: fixados primeiro e, depois, os de maior nota, até `limit`. O resto volta para o meio do feed. */
export const pickTop = <T>(candidates: T[], infoOf: (t: T) => RankInfo, scoreFor: (t: T) => number, limit = WEIGHTS.topLimit) => {
  const sorted = candidates
    .map((t) => ({ t, pinned: infoOf(t).official === 2 ? 1 : 0, score: scoreFor(t), at: infoOf(t).at }))
    .sort((a, b) => b.pinned - a.pinned || b.score - a.score || b.at - a.at)
    .map((s) => s.t);
  return { top: sorted.slice(0, limit), rest: sorted.slice(limit) };
};
