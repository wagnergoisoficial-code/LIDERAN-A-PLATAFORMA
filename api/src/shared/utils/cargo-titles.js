// Os cargos da comunidade ("Qual é o seu cargo?") e os painéis que cada um abre.
// Cada jovem pode ter até 3 cargos (ex.: 1ª Secretária + Vértice + Auxiliar do Projeto Ester):
// cada cargo com painel abre o seu painel.
// cargo: o painel que o cargo abre (null: só o título no perfil). Há a forma masculina e a feminina.
// minors: o painel do Vértice não mostra dados de ninguém, por isso também vale para menores
const TITLES = {
  lider: { label: '1º Líder', cargo: null },
  vice_lider: { label: '2º Líder (vice-líder)', cargo: 'vice_lider' },
  secretaria_1: { label: '1ª Secretária', cargo: 'secretario' },
  secretaria_2: { label: '2ª Secretária', cargo: 'secretario' },
  secretario_1: { label: '1º Secretário', cargo: 'secretario' },
  secretario_2: { label: '2º Secretário', cargo: 'secretario' },
  tesoureira_1: { label: '1ª Tesoureira', cargo: 'tesoureiro' },
  tesoureira_2: { label: '2ª Tesoureira', cargo: 'tesoureiro' },
  tesoureiro_1: { label: '1º Tesoureiro', cargo: 'tesoureiro' },
  tesoureiro_2: { label: '2º Tesoureiro', cargo: 'tesoureiro' },
  regente_1: { label: '1ª Regente', cargo: 'regente' },
  regente_2: { label: '2ª Regente', cargo: 'regente' },
  regente_1m: { label: '1º Regente', cargo: 'regente' },
  regente_2m: { label: '2º Regente', cargo: 'regente' },
  vertice: { label: 'Vértice · Conselho jovem', cargo: 'vertice', minors: true },
  conselheiro: { label: 'Conselheiro', cargo: null },
  conselheira: { label: 'Conselheira', cargo: null },
  pastor: { label: 'Pastor', cargo: null },
  // Projeto Ester: o projeto das meninas (só para quem respondeu "feminino")
  ester_coord: { label: 'Coordenadora do Projeto Ester', cargo: 'ester', minors: true, only: 'feminino' },
  ester_aux: { label: 'Auxiliar do Projeto Ester', cargo: 'ester', minors: true, only: 'feminino' },
};
const NONE = 'nenhum';
const MAX_TITLES = 3;

const labelOf = (key) => TITLES[key]?.label || null;

/** Os cargos aprovados de alguém (lista guardada em cargoTitles; contas antigas só têm cargoTitle). */
const titlesOf = (user) => {
  if (!user) return [];
  if (Array.isArray(user.cargoTitles)) return user.cargoTitles.filter((k) => TITLES[k]);
  if (typeof user.cargoTitles === 'string' && user.cargoTitles) {
    try {
      const list = JSON.parse(user.cargoTitles);
      if (Array.isArray(list)) return [...new Set(list.filter((k) => TITLES[k]))].slice(0, MAX_TITLES);
    } catch { /* valor antigo: cai no cargoTitle */ }
  }
  return user.cargoTitle && TITLES[user.cargoTitle] ? [user.cargoTitle] : [];
};

/** Os painéis que a pessoa abre: o painel dado direto em Cargos (ex.: auxiliar) e os dos seus cargos. */
const panelsOf = (user) => [...new Set([user?.cargo, ...titlesOf(user).map((k) => TITLES[k].cargo)].filter(Boolean))];

/** Para buscar no banco quem tem um painel (pelo painel direto ou por um dos cargos). */
const panelWhere = (panel) => [
  { cargo: panel },
  ...Object.keys(TITLES).filter((k) => TITLES[k].cargo === panel).map((k) => ({ cargoTitles: { contains: `"${k}"` } })),
];

module.exports = { TITLES, NONE, MAX_TITLES, labelOf, titlesOf, panelsOf, panelWhere };
