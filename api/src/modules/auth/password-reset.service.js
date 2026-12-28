// Recuperar a senha (dez/2026): a Fourux não envia e-mail, então quem ajuda é a liderança.
// O líder (ou a secretaria, ou o administrador) gera um link e manda no WhatsApp do jovem.
// O link vale uma vez só, por 24 horas; guardamos só o hash do código.
// Quem pode gerar:
//   administrador: qualquer conta de jovem ou de líder;
//   líder da comunidade: jovens e líderes da comunidade dele (o criador da comunidade, só ele mesmo);
//   secretaria (e vice-líder): só jovens da comunidade.
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const { getPrismaClient } = require('../../config/database');
const { ValidationError, NotFoundError, ForbiddenError } = require('../../shared/errors/AppError');
const { isAdmin, canManageChurch, hasCargo } = require('../../shared/utils/church.util');
const ValidationUtil = require('../../shared/utils/validation.util');
const { notifyUser } = require('../../shared/utils/notifier');
const { perLang, tr, trKey } = require('../../shared/i18n');

const prisma = () => getPrismaClient();
const HOURS = 24;
const TARGET_ROLES = ['member', 'leader'];
const PASSWORD_HINT = trKey('A senha deve ter pelo menos 8 caracteres, com letra maiúscula, minúscula e número');

const hashOf = (token) => crypto.createHash('sha256').update(String(token || '')).digest('hex');
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';

/** Confere se esta pessoa pode gerar o link para a outra (lança erro se não puder). */
const assertCanReset = async (actor, target) => {
  if (!target || !TARGET_ROLES.includes(target.role)) throw new ForbiddenError(tr('Não é possível gerar link para esta conta'));
  if (isAdmin(actor)) return null;
  if (!actor.churchId || actor.churchId !== target.churchId) throw new ForbiddenError(tr('Só para gente da sua comunidade'));
  const church = await prisma().church.findUnique({ where: { id: actor.churchId }, select: { id: true, leaderID: true } });
  if (!church || !hasCargo(actor, church, 'secretario')) throw new ForbiddenError(tr('Só a liderança e a secretaria geram este link'));
  if (target.id === church.leaderID && actor.id !== church.leaderID) throw new ForbiddenError(tr('Só o criador da comunidade gera o link dele mesmo'));
  if (target.role === 'leader' && !canManageChurch(actor, church)) throw new ForbiddenError(tr('Só a liderança gera link para um líder'));
  return church;
};

/** Gera o link (os anteriores ainda não usados deixam de valer). Devolve só o código; o app monta o endereço. */
const createLink = async (actor, targetId, { now = new Date() } = {}) => {
  const target = await prisma().user.findUnique({ where: { id: String(targetId || '') }, select: { id: true, name: true, role: true, churchId: true } });
  if (!target) throw new NotFoundError(tr('Pessoa não encontrada'));
  await assertCanReset(actor, target);
  const token = crypto.randomBytes(24).toString('base64url');
  const expiresAt = new Date(now.getTime() + HOURS * 60 * 60 * 1000);
  await prisma().$transaction([
    prisma().passwordReset.updateMany({ where: { userId: target.id, usedAt: null }, data: { usedAt: now } }),
    prisma().passwordReset.create({ data: { tokenHash: hashOf(token), expiresAt, userId: target.id, createdById: actor.id } }),
    prisma().moderationAction.create({ data: { action: 'password_link', userId: target.id, actorId: actor.id, churchId: target.churchId || null } }),
  ]);
  // Fica avisado na própria conta: se não foi ele que pediu, sabe que alguém gerou
  if (target.id !== actor.id) {
    await notifyUser(target.id, perLang(() => ({
      type: 'password_link',
      title: tr('Link para criar uma senha nova'),
      body: tr('{0} gerou um link para você criar uma senha nova. Se não foi você que pediu, avise a liderança.', actor.name),
    })));
  }
  return { token, expiresAt, name: target.name, firstName: firstName(target.name) };
};

/** O link ainda vale? (para a página mostrar "Olá, fulano" ou "link vencido"). */
const check = async (token, { now = new Date() } = {}) => {
  const row = await prisma().passwordReset.findUnique({ where: { tokenHash: hashOf(token) }, select: { expiresAt: true, usedAt: true, user: { select: { name: true } } } });
  if (!row || row.usedAt || new Date(row.expiresAt) <= now || !row.user) return { valid: false };
  return { valid: true, firstName: firstName(row.user.name), expiresAt: row.expiresAt };
};

/** Cria a senha nova. O link deixa de valer na hora, e qualquer outro link dessa pessoa também. */
const use = async (token, password, { now = new Date() } = {}) => {
  if (!ValidationUtil.validatePassword(String(password || ''))) throw new ValidationError(PASSWORD_HINT);
  const row = await prisma().passwordReset.findUnique({ where: { tokenHash: hashOf(token) }, select: { id: true, userId: true, expiresAt: true, usedAt: true } });
  if (!row || row.usedAt || new Date(row.expiresAt) <= now) throw new ValidationError(tr('Este link já foi usado ou venceu. Peça um novo à liderança.'));
  const taken = await prisma().passwordReset.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: now } });
  if (!taken.count) throw new ValidationError(tr('Este link já foi usado ou venceu. Peça um novo à liderança.'));
  const user = await prisma().user.update({ where: { id: row.userId }, data: { password: await bcrypt.hash(String(password), 10) }, select: { email: true } });
  await prisma().passwordReset.updateMany({ where: { userId: row.userId, usedAt: null }, data: { usedAt: now } });
  return { email: user.email };
};

module.exports = { HOURS, hashOf, assertCanReset, createLink, check, use };
