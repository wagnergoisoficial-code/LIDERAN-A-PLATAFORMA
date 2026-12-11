// Cargo escolhido no cadastro ("Qual é o seu cargo?"). Escolher não dá acesso a nada: vira um pedido
// que a liderança aprova ou recusa em Painel → Cargos. Aprovado, aparece no perfil e, se o cargo tem
// painel, abre o painel do setor (secretaria, tesouraria, regência; o vice-líder entra nos três).
const { getPrismaClient } = require('../../config/database');
const { ValidationError, NotFoundError, ForbiddenError } = require('../../shared/errors/AppError');
const { requireChurch, canManageChurch } = require('../../shared/utils/church.util');
const { isMinor } = require('../../shared/utils/minor.util');
const { notifyUser, notifyUsers } = require('../../shared/utils/notifier');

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

const prisma = () => getPrismaClient();
const labelOf = (key) => TITLES[key]?.label || null;

const leadershipOf = async (churchId) => {
  const church = await prisma().church.findUnique({ where: { id: churchId }, select: { id: true, name: true, leaderID: true } });
  if (!church) throw new NotFoundError('Comunidade não encontrada');
  return church;
};

const leaderChurch = async (user) => {
  const church = await prisma().church.findUnique({ where: { id: requireChurch(user) } });
  if (!church || !canManageChurch(user, church)) throw new ForbiddenError('Só a liderança desta comunidade aprova cargos');
  return church;
};

/** "Qual é o seu cargo?": nenhum fecha a pergunta; um cargo vira pedido e avisa a liderança. */
const requestTitle = async (user, key, { notify = true } = {}) => {
  const churchId = requireChurch(user);
  const value = typeof key === 'string' ? key.trim() : '';
  if (value !== NONE && !TITLES[value]) throw new ValidationError('Escolha um cargo da lista');
  if (value !== NONE && TITLES[value].only && user.gender && user.gender !== TITLES[value].only) {
    throw new ValidationError('Este cargo é do Projeto Ester, só para as meninas');
  }
  const now = new Date();

  if (value === NONE) {
    await prisma().user.update({ where: { id: user.id }, data: { cargoRequest: null, cargoAskedAt: now } });
    return { cargoRequest: null, cargoTitle: user.cargoTitle || null };
  }

  await prisma().user.update({ where: { id: user.id }, data: { cargoRequest: value, cargoAskedAt: now } });
  if (notify) {
    const church = await leadershipOf(churchId);
    const leaders = await prisma().user.findMany({ where: { churchId, role: 'leader' }, select: { id: true } });
    const ids = [...new Set([church.leaderID, ...leaders.map((l) => l.id)].filter((id) => id && id !== user.id))];
    if (ids.length) {
      await notifyUsers(ids, {
        type: 'cargo_request',
        title: `${user.name} pediu o cargo de ${labelOf(value)}`,
        body: 'Aprove ou recuse em Painel → Cargos.',
        linkType: 'cargos',
      });
    }
  }
  return { cargoRequest: value };
};

/** Pedidos à espera (só a liderança). */
const listRequests = async (user) => {
  const church = await leaderChurch(user);
  const rows = await prisma().user.findMany({
    where: { churchId: church.id, cargoRequest: { not: null } },
    select: { id: true, name: true, profileImage: true, cargoRequest: true, cargoTitle: true, cargoAskedAt: true },
    orderBy: { cargoAskedAt: 'asc' },
    take: 200,
  });
  return rows.map((r) => ({ ...r, requestLabel: labelOf(r.cargoRequest), titleLabel: labelOf(r.cargoTitle) }));
};

const memberOf = async (church, memberId) => {
  const member = await prisma().user.findFirst({
    where: { id: String(memberId || ''), churchId: church.id },
    select: { id: true, name: true, cargo: true, cargoRequest: true, cargoTitle: true, status: true, birthDate: true, age: true, role: true },
  });
  if (!member) throw new NotFoundError('Membro não encontrado nesta comunidade');
  return member;
};

/** Aprovar: o título vai para o perfil; se o cargo tem painel, a pessoa passa a ter esse painel. */
const approve = async (user, memberId) => {
  const church = await leaderChurch(user);
  const member = await memberOf(church, memberId);
  const key = member.cargoRequest;
  if (!key || !TITLES[key]) throw new ValidationError('Este pedido já foi resolvido');
  const { cargo, minors } = TITLES[key];
  const leader = member.role === 'leader' || member.role === 'admin';
  if (cargo && !leader && (member.status !== 'active' || (isMinor(member) && !minors))) {
    throw new ValidationError('Só membros adultos e ativos podem ter um cargo com painel');
  }

  // Cargo com painel substitui o anterior; cargo só de título não mexe no painel que a pessoa já tem
  const data = { cargoTitle: key, cargoRequest: null, ...(cargo && !leader && { cargo }) };
  await prisma().user.update({ where: { id: member.id }, data });
  await notifyUser(member.id, cargo && !leader
    ? { type: 'cargo', title: `Cargo aprovado: ${labelOf(key)}`, body: `Toque para abrir o seu painel em ${church.name}.`, linkType: 'panel' }
    : { type: 'cargo', title: `Cargo aprovado: ${labelOf(key)}`, body: `Já aparece no seu perfil em ${church.name}.` });
  return { id: member.id, cargoTitle: key, titleLabel: labelOf(key), cargo: data.cargo ?? member.cargo ?? null };
};

/** Recusar: o pedido sai e a pessoa recebe um aviso. */
const reject = async (user, memberId) => {
  const church = await leaderChurch(user);
  const member = await memberOf(church, memberId);
  if (!member.cargoRequest) throw new ValidationError('Este pedido já foi resolvido');
  await prisma().user.update({ where: { id: member.id }, data: { cargoRequest: null } });
  await notifyUser(member.id, {
    type: 'cargo',
    title: `O pedido de cargo (${labelOf(member.cargoRequest)}) não foi aprovado`,
    body: 'Se achar que foi engano, fale com a liderança.',
  });
  return { id: member.id };
};

/** A liderança tira o título do perfil (o painel muda-se em Cargos, como antes). */
const clearTitle = async (user, memberId) => {
  const church = await leaderChurch(user);
  const member = await memberOf(church, memberId);
  await prisma().user.update({ where: { id: member.id }, data: { cargoTitle: null } });
  return { id: member.id };
};

module.exports = { TITLES, NONE, labelOf, requestTitle, listRequests, approve, reject, clearTitle };
