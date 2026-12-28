const { ValidationError, NotFoundError, ForbiddenError } = require('../errors/AppError');
const { tr, trKey } = require('../i18n');

const NO_CHURCH_MESSAGE =
  trKey('Você ainda não faz parte de uma comunidade. Crie uma no Painel do Líder ou peça ao seu líder para adicioná-lo.');

const isAdmin = (user) => user?.role === 'admin';
const isLeaderOrAdmin = (user) => user?.role === 'leader' || user?.role === 'admin';

// Exige que o utilizador pertença a uma comunidade e devolve o seu churchId
const requireChurch = (user) => {
  if (!user?.churchId) throw new ValidationError(NO_CHURCH_MESSAGE);
  return user.churchId;
};

// Registos de outra comunidade comportam-se como inexistentes (admins têm acesso total)
const assertSameChurch = (user, entityChurchId, notFoundMessage = tr('Registro não encontrado')) => {
  if (isAdmin(user)) return;
  if (!entityChurchId || entityChurchId !== user?.churchId) {
    throw new NotFoundError(notFoundMessage);
  }
};

// Autor do registo, líder da comunidade ou admin
const assertOwnerOrLeader = (user, ownerId, message = tr('Você não tem permissão para esta ação')) => {
  if (ownerId === user?.id || isLeaderOrAdmin(user)) return;
  throw new ForbiddenError(message);
};

const assertLeader = (user, message = tr('Apenas líderes podem realizar esta ação')) => {
  if (!isLeaderOrAdmin(user)) throw new ForbiddenError(message);
};

// Gestão da comunidade: criador, líderes dessa comunidade ou admin
const canManageChurch = (user, church) =>
  isAdmin(user) ||
  church.leaderID === user?.id ||
  (user?.role === 'leader' && user?.churchId === church.id);

const canViewChurch = (user, church) => canManageChurch(user, church) || user?.churchId === church.id;

// Cargos com painel próprio; os líderes entram em todos os painéis
// auxiliar: faz a chamada só da sua igreja (congregação)
// vice_lider: entra nos painéis da secretaria, tesouraria e regência (não muda cargos nem a comunidade)
// vertice: conselho jovem (ideias, devocionais e post especial)
// ester: Projeto Ester, o projeto das meninas (posta no feed em nome do projeto)
const CARGOS = ['secretario', 'tesoureiro', 'regente', 'auxiliar', 'vice_lider', 'vertice', 'ester'];
const VICE_AREAS = ['secretario', 'tesoureiro', 'regente'];
// Os painéis de alguém: o dado direto em Cargos e os dos seus cargos (até 3)
const panelsOfUser = (user) => user?.cargos || require('./cargo-titles').panelsOf(user);
const hasCargo = (user, church, cargo) => {
  if (canManageChurch(user, church)) return true;
  if (user?.churchId !== church.id) return false;
  const mine = panelsOfUser(user);
  return mine.includes(cargo) || (mine.includes('vice_lider') && VICE_AREAS.includes(cargo));
};

module.exports = {
  panelsOfUser,
  NO_CHURCH_MESSAGE,
  isAdmin,
  isLeaderOrAdmin,
  requireChurch,
  assertSameChurch,
  assertOwnerOrLeader,
  assertLeader,
  canManageChurch,
  canViewChurch,
  CARGOS,
  hasCargo,
};
