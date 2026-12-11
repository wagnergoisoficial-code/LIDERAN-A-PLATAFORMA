// "Qual é o seu cargo?": a mesma lista do servidor. Escolher vira um pedido que a liderança aprova.
export const NO_TITLE = 'nenhum';

export const CARGO_TITLES: { value: string; label: string; panel?: string }[] = [
  { value: 'lider', label: 'Líder' },
  { value: 'vice_lider', label: 'Vice-líder', panel: 'Secretaria, Tesouraria e Regência' },
  { value: 'vertice', label: 'Vértice · Conselho jovem' },
  { value: 'secretario_1', label: '1º Secretário', panel: 'Secretaria' },
  { value: 'secretario_2', label: '2º Secretário', panel: 'Secretaria' },
  { value: 'tesoureiro_1', label: '1º Tesoureiro', panel: 'Tesouraria' },
  { value: 'tesoureiro_2', label: '2º Tesoureiro', panel: 'Tesouraria' },
  { value: 'regente_1', label: 'Regente', panel: 'Regência' },
  { value: 'regente_2', label: '2ª Regente', panel: 'Regência' },
  { value: 'conselheiro', label: 'Conselheiro' },
  { value: 'pastor', label: 'Pastor' },
];

export const cargoTitleLabel = (value?: string | null) => CARGO_TITLES.find(t => t.value === value)?.label || '';
