// Visitantes do culto. O visitante lê o QR na tela da secretaria e diz o nome e quem o convidou.
// Só a secretaria (ou o auxiliar da igreja) confirma: aí quem convidou ganha 50 pontos para a igreja dele.
// Sem confirmação não há pontos, para ninguém inventar visitantes.
const { getPrismaClient } = require('../../config/database');
const { panelWhere } = require('../../shared/utils/cargo-titles');
const { ValidationError, NotFoundError } = require('../../shared/errors/AppError');
const { notifyUser, notifyUsers } = require('../../shared/utils/notifier');
const { attendanceScope } = require('./congregation.service');
const points = require('../points/points.service');
const { perLang, tr, trData } = require('../../shared/i18n');

const prisma = () => getPrismaClient();

const NAME_MAX = 60;
// missing: o aviso quando falta (sem ele, o campo é opcional); tooLong: quando passa do limite
const clean = (value, { missing, tooLong }) => {
  const text = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (missing && text.length < 2) throw new ValidationError(missing);
  if (text.length > NAME_MAX) throw new ValidationError(tooLong);
  return text || null;
};

const dayOfCall = (call) => new Date(call.date).toISOString().slice(0, 10);

const VISITOR_SELECT = {
  id: true, name: true, invitedByText: true, status: true, createdAt: true, confirmedAt: true, rollCallId: true,
  invitedBy: { select: { id: true, name: true } },
  rollCall: { select: { id: true, title: true, date: true, congregationId: true } },
};

// O título da chamada no idioma de quem vê
const shown = (visitor) => (visitor?.rollCall ? { ...visitor, rollCall: { ...visitor.rollCall, title: trData(visitor.rollCall.title) } } : visitor);

/** O visitante (sem conta) registra-se no culto pelo QR. A chamada já foi validada pelo bilhete do QR. */
const registerFromQr = async (call, body = {}) => {
  const name = clean(body.name, { missing: tr('Escreva o seu nome'), tooLong: tr('O seu nome: no máximo {0} letras', NAME_MAX) });
  const invitedByText = clean(body.invitedBy, { tooLong: tr('Quem convidou: no máximo {0} letras', NAME_MAX) });
  const repeated = await prisma().visitor.findFirst({ where: { rollCallId: call.id, name }, select: { id: true } });
  if (repeated) return { id: repeated.id, name, repeated: true };

  const visitor = await prisma().visitor.create({ data: { name, invitedByText, rollCallId: call.id, churchId: call.churchId } });
  // A secretaria e a liderança são avisadas para confirmar
  const team = await prisma().user.findMany({
    where: { churchId: call.churchId, status: 'active', OR: [...panelWhere('secretario'), { role: 'leader' }, ...(call.congregationId ? [{ cargo: 'auxiliar', congregationId: call.congregationId }] : [])] },
    select: { id: true },
  });
  if (team.length) {
    await notifyUsers(team.map((t) => t.id), perLang(() => ({
      type: 'visitor',
      title: tr('Visitante no culto: {0}', name),
      body: invitedByText ? tr('Convidado por {0}. Confirme na Presença.', invitedByText) : tr('Confirme na Presença.'),
      linkType: 'visitors',
    })));
  }
  return { id: visitor.id, name, repeated: false };
};

/** Visitantes por confirmar (e os mais recentes já resolvidos) das chamadas que a pessoa pode ver. */
const list = async (user) => {
  const { church, congregationId } = await attendanceScope(user);
  const rows = await prisma().visitor.findMany({
    where: { churchId: church.id, ...(congregationId && { rollCall: { congregationId } }) },
    select: VISITOR_SELECT,
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return rows.map(shown);
};

const findVisitor = async (user, id) => {
  const { church, congregationId } = await attendanceScope(user);
  const visitor = await prisma().visitor.findFirst({
    where: { id: String(id || ''), churchId: church.id, ...(congregationId && { rollCall: { congregationId } }) },
    select: { ...VISITOR_SELECT, churchId: true, invitedById: true },
  });
  if (!visitor) throw new NotFoundError(tr('Visitante não encontrado'));
  return { church, visitor };
};

const memberOf = async (churchId, memberId) => {
  if (!memberId) return null;
  const member = await prisma().user.findFirst({ where: { id: String(memberId), churchId }, select: { id: true, name: true } });
  if (!member) throw new ValidationError(tr('Escolha quem convidou entre os membros da comunidade'));
  return member;
};

/** Confirmar: o visitante esteve mesmo no culto. Se alguém o convidou, essa pessoa ganha os pontos. */
const confirm = async (user, id, { invitedById } = {}) => {
  const { church, visitor } = await findVisitor(user, id);
  const inviter = await memberOf(church.id, invitedById);
  // Mudou quem convidou: quem estava antes perde os pontos deste visitante
  if (visitor.invitedById && visitor.invitedById !== inviter?.id) {
    await points.revoke({ userId: visitor.invitedById, action: 'visitante', refId: visitor.id });
  }
  const updated = await prisma().visitor.update({
    where: { id: visitor.id },
    data: { status: 'confirmed', invitedById: inviter?.id || null, confirmedById: user.id, confirmedAt: new Date() },
    select: VISITOR_SELECT,
  });
  let award = null;
  if (inviter) {
    award = await points.award({ userId: inviter.id, action: 'visitante', refId: visitor.id, day: dayOfCall(visitor.rollCall) });
    if (award) {
      await notifyUser(inviter.id, perLang(() => ({
        type: 'visitor',
        title: tr('{0} foi ao culto por você: +{1} pontos', visitor.name, award.points),
        body: award.congregation ? tr('Pontos para a {0}. Obrigado por convidar!', award.congregation) : tr('Obrigado por convidar!'),
      })));
    }
  }
  return { ...shown(updated), points: award?.points || 0 };
};

/** Recusar (nome inventado, repetido…): se já tinha dado pontos, tira. */
const reject = async (user, id) => {
  const { visitor } = await findVisitor(user, id);
  if (visitor.invitedById) await points.revoke({ userId: visitor.invitedById, action: 'visitante', refId: visitor.id });
  return shown(await prisma().visitor.update({ where: { id: visitor.id }, data: { status: 'rejected', confirmedById: user.id, confirmedAt: new Date() }, select: VISITOR_SELECT }));
};

/** A secretaria acrescenta um visitante que não leu o QR (fica logo confirmado). */
const addManually = async (user, rollCallId, body = {}) => {
  const { church, congregationId } = await attendanceScope(user);
  const call = await prisma().rollCall.findFirst({
    where: { id: String(rollCallId || ''), churchId: church.id, ...(congregationId && { congregationId }) },
    select: { id: true, date: true, churchId: true, congregationId: true },
  });
  if (!call) throw new NotFoundError(tr('Chamada não encontrada'));
  const name = clean(body.name, { missing: tr('Escreva o nome do visitante'), tooLong: tr('O nome do visitante: no máximo {0} letras', NAME_MAX) });
  const visitor = await prisma().visitor.create({ data: { name, rollCallId: call.id, churchId: church.id }, select: { id: true } });
  return confirm(user, visitor.id, { invitedById: body.invitedById });
};

module.exports = { registerFromQr, list, confirm, reject, addManually };
