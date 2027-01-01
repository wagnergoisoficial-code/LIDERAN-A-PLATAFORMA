import { tr, LOCALE } from './i18n';

// A corrida entre as igrejas, no topo do feed: o que se escreve e até onde vai cada cor.

/** "Sede + Chicopee" → "Sede e Chicopee": as igrejas que somam juntas, como se fala. */
export const spokenName = (label: string) => label.split(' + ').join(tr(' e '));

/** A frase embaixo do placar: quanto falta para a igreja da pessoa passar, ou quanto ela está na frente. mine: null sem igreja. */
export const raceLine = (mine: number | null, rival: number) => {
  if (mine === null) return tr('Qual é a sua igreja? Toque para escolher');
  if (!mine && !rival) return tr('Começou agora! O primeiro ponto pode ser seu');
  const ahead = mine - rival;
  if (ahead < 0) return tr('Faltam {0} pontos para a sua igreja passar', (1 - ahead).toLocaleString(LOCALE));
  if (ahead === 0) return tr('Empate! Mais 1 ponto e a sua igreja passa');
  return ahead === 1 ? tr('A sua igreja está 1 ponto na frente') : tr('A sua igreja está {0} pontos na frente', ahead.toLocaleString(LOCALE));
};

/** Cabo de guerra: até onde vai a cor da esquerda, em %. Quem está longe encolhe só até caberem o nome e os pontos dela. */
export const pull = (left: number, right: number) => {
  const part = left + right ? (left / (left + right)) * 100 : 50;
  return Math.round(Math.min(58, Math.max(42, part)) * 10) / 10;
};
