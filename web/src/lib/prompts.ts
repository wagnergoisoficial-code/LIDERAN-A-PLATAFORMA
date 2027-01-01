import { tr } from './i18n';

// A pergunta do "Publicar": ajuda quem não sabe o que escrever a contar algo seu.
// Uma por dia, igual para todos; "Outra pergunta" passa para a seguinte.
// Nenhuma pergunta onde a pessoa está, um segredo dela ou a vida de outra pessoa.
export const PROMPTS = [
  tr('O que Deus fez na sua semana?'),
  tr('Qual louvor não sai da sua cabeça?'),
  tr('Qual foi a melhor parte do seu dia?'),
  tr('O que você aprendeu no último culto?'),
  tr('O que te fez rir hoje?'),
  tr('Pelo que você agradece hoje?'),
  tr('Que foto te dá paz?'),
  tr('Qual versículo te segurou num dia difícil? Conte por quê.'),
  tr('Quem te ajudou esta semana? Marque e agradeça.'),
  tr('O que você está ouvindo agora?'),
  tr('Qual comida te deixa feliz? Mostre uma foto.'),
  tr('Em que página a sua Bíblia está aberta?'),
  tr('O que você quer viver com Deus este ano?'),
  tr('Como foi o último encontro com a mocidade?'),
];

const DAY_MS = 24 * 60 * 60 * 1000;

/** A pergunta do dia (no fuso do aparelho); skip: quantas vezes a pessoa pediu outra. */
export const promptOf = (skip = 0, date = new Date()) => {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
  return PROMPTS[(day + skip) % PROMPTS.length];
};
