// Setores que postam no feed em nome do setor (de dentro do seu painel).
// O post aparece no feed com o nome do setor em destaque e o nome de quem postou por baixo.
const { canManageChurch, hasCargo } = require('./church.util');
const { trKey } = require('../i18n');

// label fica em português: ao mostrar, trData(SECTORS[x].label)
const SECTORS = {
  lideranca: { label: trKey('Liderança'), cargo: null },
  secretaria: { label: trKey('Secretaria'), cargo: 'secretario' },
  vertice: { label: trKey('Vértice'), cargo: 'vertice' },
  ester: { label: trKey('Projeto Ester'), cargo: 'ester' },
};

/** Liderança: só o líder; os outros setores: quem tem o cargo (e a liderança). */
const canPostAs = (user, church, sector) => {
  const found = SECTORS[sector];
  if (!found || !church) return false;
  return found.cargo ? hasCargo(user, church, found.cargo) : canManageChurch(user, church);
};

module.exports = { SECTORS, canPostAs };
