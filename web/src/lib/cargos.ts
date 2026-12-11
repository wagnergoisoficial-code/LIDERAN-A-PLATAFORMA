export type Cargo = 'secretario' | 'tesoureiro' | 'regente' | 'auxiliar' | 'vice_lider' | 'vertice' | 'ester';
export type Area = 'lideranca' | Exclude<Cargo, 'vice_lider'>;

interface PanelUser { role?: string; cargo?: Cargo | null; churchId?: string | null; congregationId?: string | null }

export const CARGOS: { value: Cargo; label: string; area: string }[] = [
  { value: 'secretario', label: 'Secretário(a)', area: 'Secretaria' },
  { value: 'tesoureiro', label: 'Tesoureiro(a)', area: 'Tesouraria' },
  { value: 'regente', label: 'Regente', area: 'Regência' },
  // Faz a chamada só da sua igreja (precisa de ter a igreja escolhida)
  { value: 'auxiliar', label: 'Auxiliar da secretaria', area: 'Secretaria' },
  // Entra na secretaria, tesouraria e regência; cargos e comunidade ficam com o líder
  { value: 'vice_lider', label: 'Vice-líder', area: 'Vice-liderança' },
  // Conselho jovem: ideias, devocionais e o post especial do feed
  { value: 'vertice', label: 'Vértice', area: 'Vértice' },
  // Projeto das meninas: posta no feed em nome do projeto
  { value: 'ester', label: 'Projeto Ester', area: 'Projeto Ester' },
];

// Vice-líder: os painéis dos setores, menos a liderança
const VICE_AREAS: Area[] = ['secretario', 'tesoureiro', 'regente'];

export const cargoLabel = (cargo?: string | null) => CARGOS.find(c => c.value === cargo)?.label || '';

export const isLeader = (user?: PanelUser | null) => user?.role === 'leader' || user?.role === 'admin';

/** A liderança entra em todas as áreas; quem tem cargo, só na sua. A área do auxiliar é só para o auxiliar. */
export const canOpen = (user: PanelUser | null | undefined, area: Area) => {
  if (area === 'auxiliar') return user?.cargo === 'auxiliar' && !!user?.churchId && !!user?.congregationId && !isLeader(user);
  if (user?.cargo === 'vice_lider' && !isLeader(user)) return !!user.churchId && VICE_AREAS.includes(area);
  return isLeader(user) || (area !== 'lideranca' && user?.cargo === area && !!user?.churchId);
};

export const hasPanel = (user?: PanelUser | null) => isLeader(user) || !!(user?.cargo && user.churchId);

export const panelLabel = (user?: PanelUser | null) =>
  isLeader(user) ? 'Painel do líder'
    : user?.cargo === 'vice_lider' ? 'Painel do vice-líder'
    : user?.cargo === 'vertice' ? 'Painel do Vértice'
    : user?.cargo === 'ester' ? 'Painel do Projeto Ester'
      : `Painel da ${(CARGOS.find(c => c.value === user?.cargo)?.area || '').toLowerCase()}`;
