// Stories de 24 horas: foto (com legenda) ou só texto num fundo colorido.
// Todos os jovens da comunidade postam; quem postou vê quem viu. Passadas 24 horas, o story e a
// foto são apagados do banco. Quem postou e a liderança podem apagar antes.
const { getPrismaClient } = require('../../config/database');
const { requireChurch, canManageChurch } = require('../../shared/utils/church.util');
const { ValidationError, ForbiddenError, NotFoundError } = require('../../shared/errors/AppError');

const prisma = () => getPrismaClient();

const HOURS = 24;
const MAX_TEXT = 200;
// No máximo, ao mesmo tempo, por pessoa (evita encher a barra de alguém)
const MAX_ACTIVE = 15;
const BACKGROUNDS = ['roxo', 'azul', 'verde', 'laranja', 'preto'];
const POSTER_ROLES = ['member', 'leader'];
const PERSON = { id: true, name: true, profileImage: true };

const canPost = (user) => !!user?.churchId && POSTER_ROLES.includes(user.role) && (!user.status || user.status === 'active');

const uploadIdOf = (url) => String(url || '').match(/\/uploads\/([A-Za-z0-9_-]+)$/)?.[1] || null;

/** Apaga a foto guardada no banco (nunca faz falhar o pedido). */
const dropImage = async (url) => {
  const id = uploadIdOf(url);
  if (!id) return;
  try {
    await prisma().upload.deleteMany({ where: { id } });
  } catch (error) {
    console.error('Não foi possível apagar a foto do story:', error.message);
  }
};

const blockedIds = async (userId) => (await prisma().blockedUser.findMany({ where: { blockerId: userId }, select: { blockedId: true } })).map((b) => b.blockedId);

/** A barra do feed: os stories vivos da comunidade, um grupo por pessoa (o meu primeiro, depois os não vistos). */
const list = async (user, now = new Date()) => {
  const churchId = requireChurch(user);
  const hidden = await blockedIds(user.id);
  const rows = await prisma().story.findMany({
    where: { churchId, expiresAt: { gt: now }, ...(hidden.length && { authorId: { notIn: hidden } }) },
    select: {
      id: true, imageUrl: true, text: true, bg: true, createdAt: true, expiresAt: true, authorId: true,
      author: { select: PERSON },
      views: { where: { userId: user.id }, select: { userId: true } },
      _count: { select: { views: true } },
    },
    orderBy: { createdAt: 'asc' },
  });
  const groups = new Map();
  rows.forEach((s) => {
    if (!groups.has(s.authorId)) groups.set(s.authorId, { author: s.author, items: [] });
    const mine = s.authorId === user.id;
    groups.get(s.authorId).items.push({
      id: s.id, imageUrl: s.imageUrl, text: s.text, bg: s.bg, createdAt: s.createdAt, expiresAt: s.expiresAt,
      seen: mine || s.views.length > 0,
      ...(mine && { views: s._count.views }),
    });
  });
  const latest = (g) => new Date(g.items[g.items.length - 1].createdAt).getTime();
  return [...groups.values()]
    .map((g) => ({ ...g, mine: g.author.id === user.id, allSeen: g.items.every((i) => i.seen) }))
    .sort((a, b) => (b.mine - a.mine) || (a.allSeen - b.allSeen) || (latest(b) - latest(a)));
};

/** Novo story: foto (já guardada pelo envio de imagens) e/ou texto. */
const create = async (user, { text, bg } = {}, imageUrl = null, now = new Date()) => {
  try {
    const churchId = requireChurch(user);
    if (!canPost(user)) throw new ForbiddenError('Os stories são para os jovens da comunidade');
    const clean = String(text || '').replace(/\s+\n/g, '\n').trim();
    if (!imageUrl && !clean) throw new ValidationError('Escolha uma foto ou escreva um texto');
    if (clean.length > MAX_TEXT) throw new ValidationError(`O texto pode ter no máximo ${MAX_TEXT} caracteres`);
    const active = await prisma().story.count({ where: { authorId: user.id, expiresAt: { gt: now } } });
    if (active >= MAX_ACTIVE) throw new ValidationError(`Você já tem ${MAX_ACTIVE} stories no ar. Espere algum sair.`);
    return await prisma().story.create({
      data: {
        churchId,
        authorId: user.id,
        imageUrl: imageUrl || null,
        text: clean || null,
        bg: imageUrl ? null : (BACKGROUNDS.includes(bg) ? bg : BACKGROUNDS[0]),
        expiresAt: new Date(now.getTime() + HOURS * 3600 * 1000),
      },
      select: { id: true, imageUrl: true, text: true, bg: true, createdAt: true, expiresAt: true },
    });
  } catch (error) {
    // Story recusado: a foto que já tinha sido guardada não fica perdida no banco
    if (imageUrl) await dropImage(imageUrl);
    throw error;
  }
};

const findLive = async (user, id, now = new Date()) => {
  const churchId = requireChurch(user);
  const story = await prisma().story.findFirst({
    where: { id: String(id), churchId, expiresAt: { gt: now } },
    select: { id: true, authorId: true, imageUrl: true },
  });
  if (!story) throw new NotFoundError('Este story já saiu do ar');
  return story;
};

/** Marca como visto (quem postou não conta como visualização). */
const view = async (user, id, now = new Date()) => {
  const story = await findLive(user, id, now);
  if (story.authorId === user.id) return { seen: true };
  try {
    await prisma().storyView.create({ data: { storyId: story.id, userId: user.id } });
  } catch (error) {
    if (error?.code !== 'P2002') throw error;
  }
  return { seen: true };
};

/** Quem viu: só para quem postou. */
const viewers = async (user, id, now = new Date()) => {
  const story = await findLive(user, id, now);
  if (story.authorId !== user.id) throw new ForbiddenError('Só quem postou vê quem viu');
  const rows = await prisma().storyView.findMany({
    where: { storyId: story.id },
    select: { viewedAt: true, user: { select: PERSON } },
    orderBy: { viewedAt: 'desc' },
  });
  return rows.filter((r) => r.user).map((r) => ({ ...r.user, viewedAt: r.viewedAt }));
};

/** Apagar: quem postou ou a liderança da comunidade. */
const remove = async (user, id, now = new Date()) => {
  const story = await findLive(user, id, now);
  if (story.authorId !== user.id) {
    const church = await prisma().church.findUnique({ where: { id: user.churchId }, select: { id: true, leaderID: true } });
    if (!church || !canManageChurch(user, church)) throw new ForbiddenError('Só quem postou ou a liderança pode apagar');
  }
  await prisma().story.deleteMany({ where: { id: story.id } });
  await dropImage(story.imageUrl);
  return { removed: true };
};

/** Passadas 24 horas: apaga os stories e as fotos deles. */
const cleanup = async (now = new Date()) => {
  const old = await prisma().story.findMany({ where: { expiresAt: { lte: now } }, select: { id: true, imageUrl: true }, take: 500 });
  if (!old.length) return 0;
  await prisma().story.deleteMany({ where: { id: { in: old.map((s) => s.id) } } });
  const uploads = old.map((s) => uploadIdOf(s.imageUrl)).filter(Boolean);
  if (uploads.length) await prisma().upload.deleteMany({ where: { id: { in: uploads } } });
  return old.length;
};

let timer = null;
const startScheduler = () => {
  if (timer || process.env.NODE_ENV === 'test') return;
  const tick = () => cleanup().catch((error) => console.error('Stories: falha ao apagar os antigos:', error.message));
  timer = setInterval(tick, 15 * 60 * 1000);
  timer.unref?.();
  setTimeout(tick, 60 * 1000).unref?.();
};

module.exports = { HOURS, MAX_TEXT, MAX_ACTIVE, BACKGROUNDS, canPost, uploadIdOf, list, create, view, viewers, remove, cleanup, startScheduler };
