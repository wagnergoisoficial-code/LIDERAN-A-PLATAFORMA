import { tr } from './i18n';
// "Qual é o seu cargo?": a mesma lista do servidor. Escolher vira um pedido que a liderança aprova.
export const NO_TITLE = 'nenhum';

// form: a forma do título (f: feminino, m: masculino); quem respondeu o sexo vê só a sua forma
export interface CargoTitle { value: string; label: string; group: string; panel?: string; form?: 'f' | 'm' }

export const CARGO_TITLES: CargoTitle[] = [
  { value: 'lider', label: tr('1º Líder'), group: tr('Liderança') },
  { value: 'vice_lider', label: tr('2º Líder (vice-líder)'), group: tr('Liderança'), panel: tr('Secretaria, Tesouraria e Regência') },
  { value: 'secretaria_1', label: tr('1ª Secretária'), group: tr('Secretaria'), panel: tr('Secretaria') , form: 'f' },
  { value: 'secretaria_2', label: tr('2ª Secretária'), group: tr('Secretaria'), panel: tr('Secretaria') , form: 'f' },
  { value: 'secretario_1', label: tr('1º Secretário'), group: tr('Secretaria'), panel: tr('Secretaria') , form: 'm' },
  { value: 'secretario_2', label: tr('2º Secretário'), group: tr('Secretaria'), panel: tr('Secretaria') , form: 'm' },
  { value: 'tesoureira_1', label: tr('1ª Tesoureira'), group: tr('Tesouraria'), panel: tr('Tesouraria') , form: 'f' },
  { value: 'tesoureira_2', label: tr('2ª Tesoureira'), group: tr('Tesouraria'), panel: tr('Tesouraria') , form: 'f' },
  { value: 'tesoureiro_1', label: tr('1º Tesoureiro'), group: tr('Tesouraria'), panel: tr('Tesouraria') , form: 'm' },
  { value: 'tesoureiro_2', label: tr('2º Tesoureiro'), group: tr('Tesouraria'), panel: tr('Tesouraria') , form: 'm' },
  { value: 'regente_1', label: tr('1ª Regente'), group: tr('Regência'), panel: tr('Regência') , form: 'f' },
  { value: 'regente_2', label: tr('2ª Regente'), group: tr('Regência'), panel: tr('Regência') , form: 'f' },
  { value: 'regente_1m', label: tr('1º Regente'), group: tr('Regência'), panel: tr('Regência') , form: 'm' },
  { value: 'regente_2m', label: tr('2º Regente'), group: tr('Regência'), panel: tr('Regência') , form: 'm' },
  { value: 'vertice', label: tr('Vértice · Conselho jovem'), group: tr('Vértice'), panel: tr('Vértice') },
  { value: 'conselheiro', label: tr('Conselheiro'), group: tr('Outros') , form: 'm' },
  { value: 'conselheira', label: tr('Conselheira'), group: tr('Outros'), form: 'f' },
  { value: 'pastor', label: tr('Pastor'), group: tr('Outros') },
  { value: 'ester_coord', label: tr('Coordenadora do Projeto Ester'), group: tr('Projeto Ester'), panel: tr('Projeto Ester'), form: 'f' },
  { value: 'ester_aux', label: tr('Auxiliar do Projeto Ester'), group: tr('Projeto Ester'), panel: tr('Projeto Ester'), form: 'f' },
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
