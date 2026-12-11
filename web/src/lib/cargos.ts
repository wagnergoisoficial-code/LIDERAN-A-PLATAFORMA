export type Cargo = 'secretario' | 'tesoureiro' | 'regente' | 'auxiliar';
export type Area = 'lideranca' | Cargo;

interface PanelUser { role?: string; cargo?: Cargo | null; churchId?: string | null; congregationId?: string | null }

export const CARGOS: { value: Cargo; label: string; area: string }[] = [
  { value: 'secretario', label: 'Secretário(a)', area: 'Secretaria' },
  { value: 'tesoureiro', label: 'Tesoureiro(a)', area: 'Tesouraria' },
  { value: 'regente', label: 'Regente', area: 'Regência' },
  // Faz a chamada só da sua igreja (precisa de ter a igreja escolhida)
  { value: 'auxiliar', label: 'Auxiliar da secretaria', area: 'Secretaria' },
];

export const cargoLabel = (cargo?: string | null) => CARGOS.find(c => c.value === cargo)?.label || '';

export const isLeader = (user?: PanelUser | null) => user?.role === 'leader' || user?.role === 'admin';

/** A liderança entra em todas as áreas; quem tem cargo, só na sua. A área do auxiliar é só para o auxiliar. */
export const canOpen = (user: PanelUser | null | undefined, area: Area) => {
  if (area === 'auxiliar') return user?.cargo === 'auxiliar' && !!user?.churchId && !!user?.congregationId && !isLeader(user);
  return isLeader(user) || (area !== 'lideranca' && user?.cargo === area && !!user?.churchId);
};

export const hasPanel = (user?: PanelUser | null) => isLeader(user) || !!(user?.cargo && user.churchId);

export const panelLabel = (user?: PanelUser | null) =>
  isLeader(user) ? 'Painel do líder' : `Painel da ${(CARGOS.find(c => c.value === user?.cargo)?.area || '').toLowerCase()}`;
