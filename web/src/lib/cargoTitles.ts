// "Qual é o seu cargo?": a mesma lista do servidor. Escolher vira um pedido que a liderança aprova.
export const NO_TITLE = 'nenhum';

// form: a forma do título (f: feminino, m: masculino); quem respondeu o sexo vê só a sua forma
export interface CargoTitle { value: string; label: string; group: string; panel?: string; form?: 'f' | 'm' }

export const CARGO_TITLES: CargoTitle[] = [
  { value: 'lider', label: '1º Líder', group: 'Liderança' },
  { value: 'vice_lider', label: '2º Líder (vice-líder)', group: 'Liderança', panel: 'Secretaria, Tesouraria e Regência' },
  { value: 'secretaria_1', label: '1ª Secretária', group: 'Secretaria', panel: 'Secretaria' , form: 'f' },
  { value: 'secretaria_2', label: '2ª Secretária', group: 'Secretaria', panel: 'Secretaria' , form: 'f' },
  { value: 'secretario_1', label: '1º Secretário', group: 'Secretaria', panel: 'Secretaria' , form: 'm' },
  { value: 'secretario_2', label: '2º Secretário', group: 'Secretaria', panel: 'Secretaria' , form: 'm' },
  { value: 'tesoureira_1', label: '1ª Tesoureira', group: 'Tesouraria', panel: 'Tesouraria' , form: 'f' },
  { value: 'tesoureira_2', label: '2ª Tesoureira', group: 'Tesouraria', panel: 'Tesouraria' , form: 'f' },
  { value: 'tesoureiro_1', label: '1º Tesoureiro', group: 'Tesouraria', panel: 'Tesouraria' , form: 'm' },
  { value: 'tesoureiro_2', label: '2º Tesoureiro', group: 'Tesouraria', panel: 'Tesouraria' , form: 'm' },
  { value: 'regente_1', label: '1ª Regente', group: 'Regência', panel: 'Regência' , form: 'f' },
  { value: 'regente_2', label: '2ª Regente', group: 'Regência', panel: 'Regência' , form: 'f' },
  { value: 'regente_1m', label: '1º Regente', group: 'Regência', panel: 'Regência' , form: 'm' },
  { value: 'regente_2m', label: '2º Regente', group: 'Regência', panel: 'Regência' , form: 'm' },
  { value: 'vertice', label: 'Vértice · Conselho jovem', group: 'Vértice', panel: 'Vértice' },
  { value: 'conselheiro', label: 'Conselheiro', group: 'Outros' , form: 'm' },
  { value: 'conselheira', label: 'Conselheira', group: 'Outros', form: 'f' },
  { value: 'pastor', label: 'Pastor', group: 'Outros' },
  { value: 'ester_coord', label: 'Coordenadora do Projeto Ester', group: 'Projeto Ester', panel: 'Projeto Ester', form: 'f' },
  { value: 'ester_aux', label: 'Auxiliar do Projeto Ester', group: 'Projeto Ester', panel: 'Projeto Ester', form: 'f' },
];

export const CARGO_GROUPS = [...new Set(CARGO_TITLES.map(t => t.group))];

export const cargoTitleLabel = (value?: string | null) => CARGO_TITLES.find(t => t.value === value)?.label || '';

// Cada jovem pode ter até 3 cargos
export const MAX_TITLES = 3;
/** Os cargos de alguém: a lista nova (cargoTitles) ou, nas contas antigas, o cargo único (cargoTitle). */
export const titlesOf = (p?: { cargoTitles?: string[] | string | null; cargoTitle?: string | null } | null): string[] => {
  if (!p) return [];
  if (Array.isArray(p.cargoTitles)) return p.cargoTitles;
  if (typeof p.cargoTitles === 'string' && p.cargoTitles) {
    try { const list = JSON.parse(p.cargoTitles); if (Array.isArray(list)) return list; } catch { /* valor antigo */ }
  }
  return p.cargoTitle ? [p.cargoTitle] : [];
};

/** Os cargos que a pessoa vê: com o sexo respondido, só a forma dela (o Projeto Ester é só para meninas). */
export const titlesFor = (gender?: string | null) =>
  CARGO_TITLES.filter(t => !t.form || !gender || (gender === 'feminino' ? t.form === 'f' : t.form === 'm'));
