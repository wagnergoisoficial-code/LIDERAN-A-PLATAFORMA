// Cargo escolhido no cadastro ("Qual é o seu cargo?"). Escolher não dá acesso a nada: vira um pedido
// que a liderança aprova ou recusa em Painel → Cargos. Aprovado, aparece no perfil e, se o cargo tem
// painel, abre o painel do setor (secretaria, tesouraria, regência; o vice-líder entra nos três).
const { getPrismaClient } = require('../../config/database');
const { ValidationError, NotFoundError, ForbiddenError } = require('../../shared/errors/AppError');
const { requireChurch, canManageChurch } = require('../../shared/utils/church.util');
const { isMinor } = require('../../shared/utils/minor.util');
const { notifyUser, notifyUsers } = require('../../shared/utils/notifier');

const { TITLES, NONE, MAX_TITLES, labelOf, titlesOf, panelsOf } = require('../../shared/utils/cargo-titles');
const { perLang, tr } = require('../../shared/i18n');

const prisma = () => getPrismaClient();

const leadershipOf = async (churchId) => {
  const church = await prisma().church.findUnique({ where: { id: churchId }, select: { id: true, name: true, leaderID: true } });
  if (!church) throw new NotFoundError(tr('Comunidade não encontrada'));
  return church;
};

const leaderChurch = async (user) => {
  const church = await prisma().church.findUnique({ where: { id: requireChurch(user) } });
  if (!church || !canManageChurch(user, church)) throw new ForbiddenError(tr('Só a liderança desta comunidade aprova cargos'));
  return church;
};

/** "Qual é o seu cargo?": nenhum fecha a pergunta; um cargo vira pedido e avisa a liderança. */
const requestTitle = async (user, key, { notify = true } = {}) => {
  const churchId = requireChurch(user);
  const value = typeof key === 'string' ? key.trim() : '';
  if (value !== NONE && !TITLES[value]) throw new ValidationError(tr('Escolha um cargo da lista'));
  if (value !== NONE && TITLES[value].only && user.gender && user.gender !== TITLES[value].only) {
    throw new ValidationError(tr('Este cargo é do Projeto Ester, só para as meninas'));
  }
  const now = new Date();
  if (value !== NONE) {
    const current = titlesOf(await prisma().user.findUnique({ where: { id: user.id }, select: { cargoTitle: true, cargoTitles: true } }));
    if (current.includes(value)) throw new ValidationError(tr('Você já tem este cargo'));
    if (current.length >= MAX_TITLES) throw new ValidationError(tr('Você já tem {0} cargos. Para pedir outro, peça à liderança para tirar um.', MAX_TITLES));
  }

  if (value === NONE) {
    await prisma().user.update({ where: { id: user.id }, data: { cargoRequest: null, cargoAskedAt: now } });
    return { cargoRequest: null, cargoTitle: user.cargoTitle || null, cargoTitles: titlesOf(user) };
  }

  await prisma().user.update({ where: { id: user.id }, data: { cargoRequest: value, cargoAskedAt: now } });
  if (notify) {
    const church = await leadershipOf(churchId);
    const leaders = await prisma().user.findMany({ where: { churchId, role: 'leader' }, select: { id: true } });
    const ids = [...new Set([church.leaderID, ...leaders.map((l) => l.id)].filter((id) => id && id !== user.id))];
    if (ids.length) {
      await notifyUsers(ids, perLang(() => ({
        type: 'cargo_request',
        title: tr('{0} pediu o cargo de {1}', user.name, labelOf(value)),
        body: tr('Aprove ou recuse em Painel → Cargos.'),
        linkType: 'cargos',
      })));
    }
  }
  return { cargoRequest: value };
};

/** Pedidos à espera (só a liderança). */
const listRequests = async (user) => {
  const church = await leaderChurch(user);
  const rows = await prisma().user.findMany({
    where: { churchId: church.id, cargoRequest: { not: null } },
    select: { id: true, name: true, profileImage: true, cargoRequest: true, cargoTitle: true, cargoTitles: true, cargoAskedAt: true },
    orderBy: { cargoAskedAt: 'asc' },
    take: 200,
  });
  return rows.map((r) => {
    const list = titlesOf(r);
    return { ...r, cargoTitles: list, requestLabel: labelOf(r.cargoRequest), titleLabel: labelOf(r.cargoTitle), titleLabels: list.map(labelOf), full: list.length >= MAX_TITLES };
  });
};

const memberOf = async (church, memberId) => {
  const member = await prisma().user.findFirst({
    where: { id: String(memberId || ''), churchId: church.id },
    select: { id: true, name: true, cargo: true, cargoRequest: true, cargoTitle: true, cargoTitles: true, status: true, birthDate: true, age: true, role: true, gender: true },
  });
  if (!member) throw new NotFoundError(tr('Membro não encontrado nesta comunidade'));
  return member;
};

// Dar um cargo a alguém (aprovar o pedido ou a liderança dar direto): entra na lista (até 3).
// Cargo com painel abre o painel da área; não tira os painéis dos outros cargos.
const grant = async (church, member, key, { fromRequest }) => {
  if (!TITLES[key]) throw new ValidationError(tr('Escolha um cargo da lista'));
  const { cargo, minors, only } = TITLES[key];
  const leader = member.role === 'leader' || member.role === 'admin';
  if (only && member.gender && member.gender !== only) throw new ValidationError(tr('Este cargo é do Projeto Ester, só para as meninas'));
  if (cargo && !leader && (member.status !== 'active' || (isMinor(member) && !minors))) {
    throw new ValidationError(tr('Só membros adultos e ativos podem ter um cargo com painel'));
  }
  const current = titlesOf(member);
  if (!current.includes(key)) {
    if (current.length >= MAX_TITLES) {
      throw new ValidationError(tr('{0} já tem {1} cargos. Tire um antes de dar outro.', member.name.split(' ')[0], MAX_TITLES));
    }
    current.push(key);
  }
  const data = {
    cargoTitles: JSON.stringify(current), cargoTitle: current[0],
    ...((fromRequest || member.cargoRequest === key) && { cargoRequest: null }),
  };
  await prisma().user.update({ where: { id: member.id }, data });
  await notifyUser(member.id, perLang(() => (cargo && !leader
    ? { type: 'cargo', title: tr('Cargo aprovado: {0}', labelOf(key)), body: tr('Toque para abrir o seu painel em {0}.', church.name), linkType: 'panel' }
    : { type: 'cargo', title: tr('Cargo aprovado: {0}', labelOf(key)), body: tr('Já aparece no seu perfil em {0}.', church.name) })));
  const saved = { ...member, ...data };
  return {
    id: member.id, cargoTitle: current[0], cargoTitles: current, titleLabel: labelOf(key), titleLabels: current.map(labelOf),
    cargo: member.cargo || null, cargos: panelsOf(saved),
  };
};

/** Aprovar o pedido: o cargo vai para o perfil e, se tem painel, abre o painel da área. */
const approve = async (user, memberId) => {
  const church = await leaderChurch(user);
  const member = await memberOf(church, memberId);
  const key = member.cargoRequest;
  if (!key || !TITLES[key]) throw new ValidationError(tr('Este pedido já foi resolvido'));
  return grant(church, member, key, { fromRequest: true });
};

/** A liderança dá um cargo direto, sem esperar o pedido (até 3 por pessoa). */
const addTitle = async (user, memberId, key) => {
  const church = await leaderChurch(user);
  const member = await memberOf(church, memberId);
  return grant(church, member, String(key || ''), { fromRequest: false });
};

/** Recusar: o pedido sai e a pessoa recebe um aviso. */
const reject = async (user, memberId) => {
  const church = await leaderChurch(user);
  const member = await memberOf(church, memberId);
  if (!member.cargoRequest) throw new ValidationError(tr('Este pedido já foi resolvido'));
  await prisma().user.update({ where: { id: member.id }, data: { cargoRequest: null } });
  await notifyUser(member.id, perLang(() => ({
    type: 'cargo',
    title: tr('O pedido de cargo ({0}) não foi aprovado', labelOf(member.cargoRequest)),
    body: tr('Se achar que foi engano, fale com a liderança.'),
  })));
  return { id: member.id };
};

/** A liderança tira um cargo (ou todos, sem dizer qual). O painel desse cargo sai junto. */
const clearTitle = async (user, memberId, key = null) => {
  const church = await leaderChurch(user);
  const member = await memberOf(church, memberId);
  const left = key ? titlesOf(member).filter((k) => k !== key) : [];
  const data = { cargoTitles: left.length ? JSON.stringify(left) : null, cargoTitle: left[0] || null };
  await prisma().user.update({ where: { id: member.id }, data });
  return { id: member.id, cargoTitle: data.cargoTitle, cargoTitles: left, titleLabels: left.map(labelOf), cargos: panelsOf({ ...member, ...data }) };
};

module.exports = { TITLES, NONE, MAX_TITLES, labelOf, titlesOf, panelsOf, requestTitle, listRequests, approve, addTitle, reject, clearTitle };
