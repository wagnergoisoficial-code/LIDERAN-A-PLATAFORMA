// A pasta de jogos da Fourux: cada jogo novo entra nesta lista, um por um.
// (O primeiro vai ser o Quiz da Bíblia, valendo pontos no placar.)
export interface GameEntry {
  id: string;          // vira o endereço: /jogos/<id>
  title: string;
  description: string;
  icon: string;        // nome do ícone (components/Icon)
  points?: string;     // ex.: "até 10 pontos por dia"
}

export const GAMES: GameEntry[] = [
  { id: 'quiz', title: 'Quiz da Bíblia', description: '5 níveis, do fácil ao ultra difícil', icon: 'book', points: 'Até 20 pontos por dia' },
  { id: 'duelo', title: 'Duelo bíblico', description: 'Desafie alguém de qualquer igreja', icon: 'users', points: 'Vitória +10, derrota +2' },
];
