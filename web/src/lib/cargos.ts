import { tr } from './i18n';
export type Cargo = 'secretario' | 'tesoureiro' | 'regente' | 'auxiliar' | 'vice_lider' | 'vertice' | 'ester';
export type Area = 'lideranca' | Exclude<Cargo, 'vice_lider'>;

interface PanelUser { role?: string; cargo?: Cargo | null; cargos?: string[] | null; churchId?: string | null; congregationId?: string | null }

/** Os painéis da pessoa: o dado direto em Cargos e os dos seus cargos (até 3). */
export const panelsOf = (user?: PanelUser | null): string[] => (user?.cargos?.length ? user.cargos : user?.cargo ? [user.cargo] : []);

export const CARGOS: { value: Cargo; label: string; area: string }[] = [
  { value: 'secretario', label: tr('Secretário(a)'), area: tr('Secretaria') },
  { value: 'tesoureiro', label: tr('Tesoureiro(a)'), area: tr('Tesouraria') },
  { value: 'regente', label: tr('Regente'), area: tr('Regência') },
  // Faz a chamada só da sua igreja (precisa de ter a igreja escolhida)
  { value: 'auxiliar', label: tr('Auxiliar da secretaria'), area: tr('Secretaria') },
  // Entra na secretaria, tesouraria e regência; cargos e comunidade ficam com o líder
  { value: 'vice_lider', label: tr('Vice-líder'), area: tr('Vice-liderança') },
  // Conselho jovem: ideias, devocionais e o post especial do feed
  { value: 'vertice', label: tr('Vértice'), area: tr('Vértice') },
  // Projeto das meninas: posta no feed em nome do projeto
  { value: 'ester', label: tr('Projeto Ester'), area: tr('Projeto Ester') },
];

// Vice-líder: os painéis dos setores, menos a liderança
const VICE_AREAS: Area[] = ['secretario', 'tesoureiro', 'regente'];

export const cargoLabel = (cargo?: string | null) => CARGOS.find(c => c.value === cargo)?.label || '';

export const isLeader = (user?: PanelUser | null) => user?.role === 'leader' || user?.role === 'admin';

/** A liderança entra em todas as áreas; quem tem cargo, só na sua. A área do auxiliar é só para o auxiliar. */
export const canOpen = (user: PanelUser | null | undefined, area: Area) => {
  const mine = panelsOf(user);
  if (area === 'auxiliar') return mine.includes('auxiliar') && !!user?.churchId && !!user?.congregationId && !isLeader(user);
  if (isLeader(user)) return true;
  if (area === 'lideranca' || !user?.churchId) return false;
  return mine.includes(area) || (mine.includes('vice_lider') && VICE_AREAS.includes(area));
};

export const hasPanel = (user?: PanelUser | null) => isLeader(user) || !!(panelsOf(user).length && user?.churchId);

// Frases inteiras: em inglês a ordem das palavras é outra
const ONE_PANEL: Record<string, string> = {
  secretario: tr('Painel da secretaria'), auxiliar: tr('Painel da secretaria'), tesoureiro: tr('Painel da tesouraria'), regente: tr('Painel da regência'),
  vice_lider: tr('Painel do vice-líder'), vertice: tr('Painel do Vértice'), ester: tr('Painel do Projeto Ester'),
};
export const panelLabel = (user?: PanelUser | null) => {
  if (isLeader(user)) return tr('Painel do líder');
  const mine = panelsOf(user);
  if (mine.length > 1) return tr('Meus painéis');
  return ONE_PANEL[mine[0]] || tr('Painel');
};
