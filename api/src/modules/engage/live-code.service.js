// Palavra-código da live: o Vértice ou a liderança cria uma palavra que é dita na live do YouTube.
// Quem assistiu digita a palavra na Fourux e ganha pontos para si e para a sua igreja (uma vez por live).
// A palavra nunca vai para os jovens pelo servidor: só quem a criou (e o Vértice/liderança) a vê.
const { getPrismaClient } = require('../../config/database');
const { ValidationError, NotFoundError, ForbiddenError } = require('../../shared/errors/AppError');
const { requireChurch, hasCargo } = require('../../shared/utils/church.util');
const { notifyChurch } = require('../../shared/utils/notifier');
const points = require('../points/points.service');
const { perLang, tr } = require('../../shared/i18n');

const HOUR_MS = 60 * 60 * 1000;
const DEFAULT_HOURS = 3;
const MAX_HOURS = 12;
const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'];

const prisma = () => getPrismaClient();

/** "Fé  Viva!" → "FEVIVA": sem acentos, sem espaços, maiúsculas. */
const normalize = (value) => String(value || '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toUpperCase().replace(/[^A-Z0-9]/g, '');

const churchOf = async (user) => {
  const church = await prisma().church.findUnique({ where: { id: requireChurch(user) }, select: { id: true, leaderID: true } });
  if (!church) throw new NotFoundError(tr('Comunidade não encontrada'));
  return church;
};

const canManage = (user, church) => hasCargo(user, church, 'vertice');

const managerChurch = async (user) => {
  const church = await churchOf(user);
  if (!canManage(user, church)) throw new ForbiddenError(tr('Só o Vértice e a liderança criam a palavra-código'));
  return church;
};

const linkOf = (value) => {
  const link = typeof value === 'string' ? value.trim() : '';
  if (!link) return null;
  let url;
  try {
    url = new URL(link);
  } catch {
    throw new ValidationError(tr('O link da live precisa ser do YouTube'));
  }
  if (url.protocol !== 'https:' || !YOUTUBE_HOSTS.includes(url.hostname.toLowerCase())) {
    throw new ValidationError(tr('O link da live precisa ser do YouTube'));
  }
  return url.toString().slice(0, 300);
};

const findActive = (churchId, now = new Date()) =>
  prisma().liveCode.findFirst({
    where: { churchId, expiresAt: { gt: now } },
    orderBy: { createdAt: 'desc' },
    include: { _count: { select: { claims: true } } },
  });

// Para o jovem: a live está no ar e se ele já pegou os pontos. Para o Vértice: também a palavra e quantos pegaram.
const format = (live, { claimed, manager }) => ({
  id: live.id,
  title: live.title,
  link: live.link,
  expiresAt: live.expiresAt,
  claimed: !!claimed,
  points: points.RULES.live.points,
  ...(manager && { code: live.code, claims: live._count?.claims || 0 }),
});

const active = async (user, now = new Date()) => {
  if (!user?.churchId) return null;
  const live = await findActive(user.churchId, now);
  if (!live) return null;
  const church = await churchOf(user);
  const claimed = await prisma().liveCodeClaim.findUnique({ where: { liveCodeId_userId: { liveCodeId: live.id, userId: user.id } } });
  return format(live, { claimed, manager: canManage(user, church) });
};

const create = async (user, dto = {}, now = new Date()) => {
  const church = await managerChurch(user);
  const raw = typeof dto.code === 'string' ? dto.code.trim() : '';
  if (raw.length > 30) throw new ValidationError(tr('Palavra-código: no máximo 30 letras'));
  const code = normalize(raw);
  if (code.length < 3) throw new ValidationError(tr('A palavra-código precisa de pelo menos 3 letras'));
  const title = typeof dto.title === 'string' && dto.title.trim() ? dto.title.trim().replace(/\s+/g, ' ') : null;
  if (title && title.length > 80) throw new ValidationError(tr('Título: no máximo 80 letras'));
  const link = linkOf(dto.link);
  const hours = dto.hours === undefined || dto.hours === null || dto.hours === '' ? DEFAULT_HOURS : Number(dto.hours);
  if (!Number.isInteger(hours) || hours < 1 || hours > MAX_HOURS) throw new ValidationError(tr('A palavra vale de 1 a {0} horas', MAX_HOURS));

  // Uma live de cada vez: a anterior deixa de valer
  await prisma().liveCode.updateMany({ where: { churchId: church.id, expiresAt: { gt: now } }, data: { expiresAt: now } });
  const live = await prisma().liveCode.create({
    data: { churchId: church.id, code, title, link, expiresAt: new Date(now.getTime() + hours * HOUR_MS), createdById: user.id },
    include: { _count: { select: { claims: true } } },
  });

  await notifyChurch(church.id, user.id, perLang(() => ({
    type: 'live',
    title: title ? tr('🔴 Ao vivo: {0}', title) : tr('🔴 Estamos ao vivo'),
    body: tr('Assista e digite a palavra-código na Fourux: +{0} pontos para a sua igreja', points.RULES.live.points),
    linkId: live.id,
    linkType: 'live',
    push: true,
  })));
  return format(live, { claimed: false, manager: true });
};

const claim = async (user, word, now = new Date()) => {
  const churchId = requireChurch(user);
  const live = await findActive(churchId, now);
  if (!live) throw new ValidationError(tr('Não há live com palavra-código agora'));
  const typed = normalize(word);
  if (!typed) throw new ValidationError(tr('Digite a palavra-código'));
  if (typed !== live.code) throw new ValidationError(tr('Não é essa a palavra. Fique de olho na live!'));

  let awarded = null;
  let already = false;
  try {
    await prisma().liveCodeClaim.create({ data: { liveCodeId: live.id, userId: user.id } });
    awarded = await points.award({ userId: user.id, action: 'live', refId: live.id, now });
  } catch (error) {
    if (error?.code !== 'P2002') throw error;
    already = true;
  }
  return { claimed: true, already, points: awarded?.points || 0 };
};

const end = async (user, id, now = new Date()) => {
  const church = await managerChurch(user);
  const live = await prisma().liveCode.findUnique({ where: { id } });
  if (!live || live.churchId !== church.id) throw new NotFoundError(tr('Live não encontrada'));
  if (live.expiresAt > now) await prisma().liveCode.update({ where: { id }, data: { expiresAt: now } });
};

module.exports = { normalize, active, create, claim, end };
