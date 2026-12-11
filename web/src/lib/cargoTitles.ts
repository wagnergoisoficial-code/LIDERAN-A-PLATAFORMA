// "Qual é o seu cargo?": a mesma lista do servidor. Escolher vira um pedido que a liderança aprova.
export const NO_TITLE = 'nenhum';

export interface CargoTitle { value: string; label: string; group: string; panel?: string }

export const CARGO_TITLES: CargoTitle[] = [
  { value: 'lider', label: '1º Líder', group: 'Liderança' },
  { value: 'vice_lider', label: '2º Líder (vice-líder)', group: 'Liderança', panel: 'Secretaria, Tesouraria e Regência' },
  { value: 'secretaria_1', label: '1ª Secretária', group: 'Secretaria', panel: 'Secretaria' },
  { value: 'secretaria_2', label: '2ª Secretária', group: 'Secretaria', panel: 'Secretaria' },
  { value: 'secretario_1', label: '1º Secretário', group: 'Secretaria', panel: 'Secretaria' },
  { value: 'secretario_2', label: '2º Secretário', group: 'Secretaria', panel: 'Secretaria' },
  { value: 'tesoureira_1', label: '1ª Tesoureira', group: 'Tesouraria', panel: 'Tesouraria' },
  { value: 'tesoureira_2', label: '2ª Tesoureira', group: 'Tesouraria', panel: 'Tesouraria' },
  { value: 'tesoureiro_1', label: '1º Tesoureiro', group: 'Tesouraria', panel: 'Tesouraria' },
  { value: 'tesoureiro_2', label: '2º Tesoureiro', group: 'Tesouraria', panel: 'Tesouraria' },
  { value: 'regente_1', label: '1ª Regente', group: 'Regência', panel: 'Regência' },
  { value: 'regente_2', label: '2ª Regente', group: 'Regência', panel: 'Regência' },
  { value: 'regente_1m', label: '1º Regente', group: 'Regência', panel: 'Regência' },
  { value: 'regente_2m', label: '2º Regente', group: 'Regência', panel: 'Regência' },
  { value: 'vertice', label: 'Vértice · Conselho jovem', group: 'Vértice', panel: 'Vértice' },
  { value: 'conselheiro', label: 'Conselheiro', group: 'Outros' },
  { value: 'pastor', label: 'Pastor', group: 'Outros' },
];

export const CARGO_GROUPS = [...new Set(CARGO_TITLES.map(t => t.group))];

export const cargoTitleLabel = (value?: string | null) => CARGO_TITLES.find(t => t.value === value)?.label || '';
