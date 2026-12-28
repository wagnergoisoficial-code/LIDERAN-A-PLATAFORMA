import { tr } from '../lib/i18n';
// A pasta de jogos da Fourux: cada jogo novo entra nesta lista, um por um.
// (O primeiro vai ser o Quiz da Bíblia, valendo pontos no placar.)
export interface GameEntry {
  id: string;          // vira o endereço: /jogos/<id>
  title: string;
  description: string;
  icon: string;        // nome do ícone (components/Icon)
  points?: string;     // ex.: "até 10 pontos por dia"
  href?: string;       // jogo com página própria, em public/jogos/<id>/ (abre fora do React Router)
  testing?: boolean;   // em teste: na lista só para a liderança e, em Conquista de Canaã, para as duas igrejas da semana
}

export const GAMES: GameEntry[] = [
  { id: 'quiz', title: tr('Quiz da Bíblia'), description: tr('5 níveis, do fácil ao ultra difícil'), icon: 'book', points: tr('Até 20 pontos por dia') },
  { id: 'duelo', title: tr('Duelo de igrejas'), description: tr('Ao vivo, uma igreja contra a outra'), icon: 'users', points: tr('Até 20 pontos por dia'), href: '/jogos/duelo/index.html' },
  { id: 'canaa', title: tr('Conquista de Canaã'), description: tr('Estratégia no mapa, uma jogada por dia'), icon: 'shield', points: tr('5 pontos por noite'), href: '/jogos/canaa/index.html', testing: true },
];
