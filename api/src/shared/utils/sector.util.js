// Setores que postam no feed em nome do setor (de dentro do seu painel).
// O post aparece no feed com o nome do setor em destaque e o nome de quem postou por baixo.
const { canManageChurch, hasCargo } = require('./church.util');

const SECTORS = {
  lideranca: { label: 'Liderança', cargo: null },
  secretaria: { label: 'Secretaria', cargo: 'secretario' },
  vertice: { label: 'Vértice', cargo: 'vertice' },
  ester: { label: 'Projeto Ester', cargo: 'ester' },
};

/** Liderança: só o líder; os outros setores: quem tem o cargo (e a liderança). */
const canPostAs = (user, church, sector) => {
  const found = SECTORS[sector];
  if (!found || !church) return false;
  return found.cargo ? hasCargo(user, church, found.cargo) : canManageChurch(user, church);
};

module.exports = { SECTORS, canPostAs };
