// Igrejas (congregações) dentro de uma comunidade, ex.: UMADBRÁS Sede, Waterbury e Chicopee.
// A secretaria cria as igrejas e diz a que igreja pertence cada jovem; o jovem pode escolher a sua
// uma vez (depois só a secretaria muda, para o campeonato ser justo). A presença conta por igreja.
const { getPrismaClient } = require('../../config/database');
const { ValidationError, NotFoundError, ForbiddenError } = require('../../shared/errors/AppError');
const { requireChurch, hasCargo } = require('../../shared/utils/church.util');
const { tr } = require('../../shared/i18n');

const MAX_CONGREGATIONS = 20;
const NAME_MAX = 60;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const prisma = () => getPrismaClient();

const churchOf = async (user) => {
  const church = await prisma().church.findUnique({ where: { id: requireChurch(user) } });
  if (!church) throw new NotFoundError(tr('Comunidade não encontrada'));
  return church;
};

const secretaryChurch = async (user) => {
  const church = await churchOf(user);
  if (!hasCargo(user, church, 'secretario')) throw new ForbiddenError(tr('Só a liderança e a secretaria organizam as igrejas'));
  return church;
};

const nameOf = (value) => {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (!name) throw new ValidationError(tr('Informe o nome da igreja'));
  if (name.length > NAME_MAX) throw new ValidationError(tr('Nome da igreja: no máximo {0} caracteres', NAME_MAX));
  return name;
};

const congregationOf = async (churchId, id) => {
  if (!id) return null;
  const found = await prisma().congregation.findFirst({ where: { id: String(id), churchId }, select: { id: true, name: true } });
  if (!found) throw new ValidationError(tr('Igreja não encontrada nesta comunidade'));
  return found;
};

const sameName = (error) => {
  if (error?.code === 'P2002') throw new ValidationError(tr('Já existe uma igreja com esse nome'));
  throw error;
};

/**
 * Quem pode fazer a chamada e de quem: a secretaria (e a liderança) faz de todas as igrejas;
 * o auxiliar da secretaria só da sua igreja. Devolve { church, congregationId } (null = todas).
 */
const attendanceScope = async (user) => {
  const church = await churchOf(user);
  if (hasCargo(user, church, 'secretario')) return { church, congregationId: null };
  if (user?.cargo === 'auxiliar' && user.churchId === church.id && user.congregationId) {
    return { church, congregationId: user.congregationId };
  }
  throw new ForbiddenError(tr('A chamada é só para a secretaria e para os auxiliares de cada igreja'));
};

/** Lista das igrejas com quantos jovens ativos tem cada uma (e quantos ainda sem igreja). */
const list = async (user) => {
  const church = await churchOf(user);
  const [rows, without] = await Promise.all([
    prisma().congregation.findMany({
      where: { churchId: church.id },
      select: { id: true, name: true, scoreWithId: true, _count: { select: { members: { where: { status: 'active' } } } } },
      orderBy: { name: 'asc' },
    }),
    prisma().user.count({ where: { churchId: church.id, status: 'active', congregationId: null } }),
  ]);
  return {
    congregations: rows.map((r) => ({ id: r.id, name: r.name, members: r._count.members, scoreWithId: r.scoreWithId || null })),
    withoutCongregation: without,
    mine: user.congregationId || null,
  };
};

const create = async (user, body = {}) => {
  const church = await secretaryChurch(user);
  const count = await prisma().congregation.count({ where: { churchId: church.id } });
  if (count >= MAX_CONGREGATIONS) throw new ValidationError(tr('No máximo {0} igrejas por comunidade', MAX_CONGREGATIONS));
  return prisma().congregation.create({ data: { name: nameOf(body.name), churchId: church.id }, select: { id: true, name: true } }).catch(sameName);
};

const rename = async (user, id, body = {}) => {
  const church = await secretaryChurch(user);
  await congregationOf(church.id, id);
  return prisma().congregation.update({ where: { id }, data: { name: nameOf(body.name) }, select: { id: true, name: true } }).catch(sameName);
};

// Apagar a igreja não apaga ninguém: os jovens ficam sem igreja e as chamadas dela passam a "todas"
const remove = async (user, id) => {
  const church = await secretaryChurch(user);
  await congregationOf(church.id, id);
  await prisma().$transaction([
    // O auxiliar dessa igreja deixa de ter o cargo (não teria de quem fazer a chamada)
    prisma().user.updateMany({ where: { congregationId: id, cargo: 'auxiliar' }, data: { cargo: null } }),
    // Quem pontuava junto com ela volta a pontuar sozinha
    prisma().congregation.updateMany({ where: { scoreWithId: id }, data: { scoreWithId: null } }),
    prisma().congregation.delete({ where: { id } }),
  ]);
};

/**
 * Pontuar junto: a igreja soma os pontos com outra no placar (ex.: Chicopee com a Sede).
 * targetId vazio: volta a pontuar sozinha. Sem correntes (A com B com C).
 */
const scoreWith = async (user, id, targetId) => {
  const church = await secretaryChurch(user);
  await congregationOf(church.id, id);
  if (!targetId) {
    return prisma().congregation.update({ where: { id }, data: { scoreWithId: null }, select: { id: true, name: true, scoreWithId: true } });
  }
  if (targetId === id) throw new ValidationError(tr('Escolha outra igreja'));
  const target = await prisma().congregation.findFirst({ where: { id: String(targetId), churchId: church.id }, select: { id: true, name: true, scoreWithId: true } });
  if (!target) throw new NotFoundError(tr('Igreja não encontrada'));
  if (target.scoreWithId) throw new ValidationError(tr('{0} já pontua junto com outra igreja', target.name));
  const joined = await prisma().congregation.count({ where: { scoreWithId: id } });
  if (joined) throw new ValidationError(tr('Outra igreja já pontua junto com esta. Desfaça isso antes.'));
  return prisma().congregation.update({ where: { id }, data: { scoreWithId: target.id }, select: { id: true, name: true, scoreWithId: true } });
};

/** A secretaria diz a que igreja pertence um jovem (vazio: sem igreja). */
const assign = async (user, memberId, congregationId) => {
  const church = await secretaryChurch(user);
  const member = await prisma().user.findFirst({ where: { id: String(memberId), churchId: church.id }, select: { id: true, cargo: true } });
  if (!member) throw new NotFoundError(tr('Membro não encontrado nesta comunidade'));
  const congregation = await congregationOf(church.id, congregationId || null);
  const data = { congregationId: congregation?.id || null };
  // Sem igreja, o auxiliar perde o cargo
  if (!congregation && member.cargo === 'auxiliar') data.cargo = null;
  await prisma().user.update({ where: { id: member.id }, data });
  if (data.congregationId) await require('../points/points.service').claimForCongregation(member.id, data.congregationId);
  return { id: member.id, congregationId: data.congregationId, cargo: data.cargo === null ? null : member.cargo };
};

/** O próprio jovem escolhe a sua igreja, só se ainda não tiver uma. */
const chooseMine = async (user, congregationId) => {
  const church = await churchOf(user);
  const congregation = await congregationOf(church.id, congregationId);
  if (!congregation) throw new ValidationError(tr('Escolha a sua igreja'));
  const { count } = await prisma().user.updateMany({
    where: { id: user.id, churchId: church.id, congregationId: null },
    data: { congregationId: congregation.id },
  });
  if (!count) throw new ValidationError(tr('A sua igreja já está escolhida. Para mudar, fale com a secretaria.'));
  await require('../points/points.service').claimForCongregation(user.id, congregation.id);
  return { congregationId: congregation.id, name: congregation.name };
};

const monthRange = (month) => {
  const value = month && MONTH.test(month) ? month : new Date().toISOString().slice(0, 7);
  const [y, m] = value.split('-').map(Number);
  return { month: value, from: new Date(Date.UTC(y, m - 1, 1)), to: new Date(Date.UTC(y, m, 1)) };
};

/**
 * Campeonato entre as igrejas no mês: percentagem de presença.
 * Numa chamada de todas as igrejas, cada igreja conta os seus jovens; numa chamada de uma igreja, só ela conta.
 * Percentagem (e não total) para a igreja pequena poder ganhar à grande.
 */
const ranking = async (user, month) => {
  const church = await churchOf(user);
  const range = monthRange(month);
  const [congregations, calls] = await Promise.all([
    prisma().congregation.findMany({
      where: { churchId: church.id },
      select: { id: true, name: true, members: { where: { status: 'active' }, select: { id: true } } },
      orderBy: { name: 'asc' },
    }),
    prisma().rollCall.findMany({
      where: { churchId: church.id, date: { gte: range.from, lt: range.to } },
      select: { congregationId: true, present: { select: { userId: true } } },
    }),
  ]);

  const rows = congregations.map((c) => {
    const ids = new Set(c.members.map((m) => m.id));
    let expected = 0;
    let presences = 0;
    let meetings = 0;
    for (const call of calls) {
      if (call.congregationId && call.congregationId !== c.id) continue;
      if (!ids.size) continue;
      meetings += 1;
      expected += ids.size;
      presences += call.present.filter((p) => ids.has(p.userId)).length;
    }
    return {
      id: c.id,
      name: c.name,
      members: ids.size,
      meetings,
      presences,
      rate: expected ? Math.round((presences / expected) * 1000) / 10 : null,
    };
  });
  rows.sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || b.presences - a.presences || a.name.localeCompare(b.name, 'pt'));
  return { month: range.month, congregations: rows };
};

module.exports = { attendanceScope, list, create, rename, remove, scoreWith, assign, chooseMine, ranking, monthRange };
