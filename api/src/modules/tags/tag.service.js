// Marcar pessoas: numa publicação, num vídeo ou num story (até 10 por vez), e @menções nos comentários.
// Só se marca gente ativa da mesma comunidade, sem bloqueio de nenhum dos lados. Sem "@todos".
// A pessoa marcada recebe aviso no celular e pode tirar a marcação.
const { getPrismaClient } = require('../../config/database');
const { notifyUser, preview } = require('../../shared/utils/notifier');
const { requireChurch } = require('../../shared/utils/church.util');
const { NotFoundError, ForbiddenError } = require('../../shared/errors/AppError');
const { mentionedIds, keepOnly, plainText } = require('../../shared/utils/mentions');
const spaces = require('../../shared/utils/spaces.util');
const { perLang, tr, trData, trKey } = require('../../shared/i18n');

const prisma = () => getPrismaClient();
const MAX_TAGS = 10;
const TAGGABLE_ROLES = ['member', 'leader'];
const PERSON = { id: true, name: true, profileImage: true };
const WHERE = { post: 'postId', video: 'videoId', story: 'storyId' };

/** Ids que vêm do app: lista, JSON ("[...]") ou separados por vírgula. */
const idsOf = (raw) => {
  let list = raw;
  if (typeof raw === 'string') {
    try { list = JSON.parse(raw); } catch { list = raw.split(','); }
  }
  if (!Array.isArray(list)) return [];
  return [...new Set(list.map((x) => String(x || '').trim()).filter((x) => /^[A-Za-z0-9_-]{1,40}$/.test(x)))];
};

/** Quem a pessoa bloqueou e quem a bloqueou (nos dois casos, não se marcam). */
const blockedBothWays = async (userId) => {
  const rows = await prisma().blockedUser.findMany({
    where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
    select: { blockerId: true, blockedId: true },
  });
  return [...new Set(rows.map((r) => (r.blockerId === userId ? r.blockedId : r.blockerId)))];
};

/** Quem dá para marcar: a gente ativa da comunidade (para a lista do app). */
const people = async (user) => {
  const churchId = requireChurch(user);
  const hidden = await blockedBothWays(user.id);
  const rows = await prisma().user.findMany({
    where: { churchId, status: 'active', role: { in: TAGGABLE_ROLES }, id: { notIn: [user.id, ...hidden] } },
    select: { ...PERSON, congregation: { select: { name: true } } },
    orderBy: { name: 'asc' },
    take: 1000,
  });
  return rows.map((p) => ({ id: p.id, name: p.name, profileImage: p.profileImage || null, congregation: p.congregation?.name || null }));
};

/** Dos ids pedidos, só os que podem ser marcados por esta pessoa (até 10). */
const validTargets = async (user, raw) => {
  const ids = idsOf(raw).filter((id) => id !== user.id).slice(0, MAX_TAGS);
  if (!ids.length || !user.churchId) return [];
  const hidden = await blockedBothWays(user.id);
  const ok = await prisma().user.findMany({
    where: { id: { in: ids.filter((id) => !hidden.includes(id)) }, churchId: user.churchId, status: 'active', role: { in: TAGGABLE_ROLES } },
    select: { id: true },
  });
  const allowed = ok.map((u) => u.id);
  return ids.filter((id) => allowed.includes(id));
};

const WHAT = { foto: trKey('numa foto'), post: trKey('numa publicação'), video: trKey('num vídeo'), story: trKey('no story') };
const LINK = { post: 'tag_post', video: 'tag_video', story: 'story' };

/**
 * Marca as pessoas no que acabou de ser postado e avisa cada uma no celular.
 * kind: post | video | story. Devolve as marcações criadas ({ id, userId, name }).
 */
const tagOn = async (user, kind, refId, raw, { photo = false, label = '' } = {}) => {
  const field = WHERE[kind];
  const targets = field ? await validTargets(user, raw) : [];
  const made = [];
  for (const userId of targets) {
    try {
      const t = await prisma().tag.create({ data: { userId, byId: user.id, [field]: refId }, select: { id: true, userId: true, user: { select: PERSON } } });
      made.push({ id: t.id, userId: t.userId, name: t.user?.name || '' });
    } catch (error) {
      if (error?.code !== 'P2002') throw error; // já estava marcada
    }
  }
  const what = kind === 'post' && photo ? WHAT.foto : WHAT[kind];
  for (const t of made) {
    await notifyUser(t.userId, perLang(() => ({
      type: 'tag',
      title: tr('{0} marcou você {1}', user.name, trData(what)),
      body: preview(label) || tr('Toque para ver na Fourux'),
      linkId: refId,
      linkType: LINK[kind],
      push: true,
      tag: `tag-${refId}`,
    })));
  }
  return made;
};

/** As marcações como o app mostra: quem foi marcado (com link para o perfil). */
const formatTags = (tags) => (tags || []).filter((t) => t.user).map((t) => ({ id: t.id, userId: t.user.id, name: t.user.name }));
const TAGS_INCLUDE = { select: { id: true, user: { select: { id: true, name: true } } }, orderBy: { createdAt: 'asc' } };

/** Tirar a marcação: quem foi marcado ou quem marcou. */
const untag = async (user, id) => {
  const tag = await prisma().tag.findUnique({ where: { id: String(id) }, select: { id: true, userId: true, byId: true } });
  if (!tag) throw new NotFoundError(tr('Marcação não encontrada'));
  if (tag.userId !== user.id && tag.byId !== user.id) throw new ForbiddenError(tr('Só quem foi marcado (ou quem marcou) pode tirar a marcação'));
  await prisma().tag.deleteMany({ where: { id: tag.id } });
  return { removed: true };
};

/** A aba "Marcações" do perfil: as publicações e os vídeos em que a pessoa foi marcada. */
const ofUser = async (viewer, userId) => {
  const churchId = requireChurch(viewer);
  const person = await prisma().user.findUnique({ where: { id: String(userId) }, select: { id: true, churchId: true } });
  if (!person || person.churchId !== churchId) return [];
  const hidden = await blockedBothWays(viewer.id);
  if (hidden.includes(person.id)) return [];
  const rows = await prisma().tag.findMany({
    where: { userId: person.id, OR: [{ postId: { not: null } }, { videoId: { not: null } }] },
    select: {
      id: true, createdAt: true, byId: true,
      post: { select: { id: true, imageUrl: true, content: true, churchId: true, userId: true } },
      video: { select: { id: true, title: true, provider: true, sourceId: true, thumbnailKey: true, format: true, status: true, churchId: true, userId: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 60,
  });
  return rows.map((t) => {
    if (t.post && t.post.churchId === churchId && !hidden.includes(t.post.userId)) {
      return { id: t.id, kind: 'post', refId: t.post.id, imageUrl: t.post.imageUrl || null, text: preview(plainText(t.post.content), 90), createdAt: t.createdAt };
    }
    if (t.video && t.video.status === 'approved' && t.video.churchId === churchId && !hidden.includes(t.video.userId)) {
      const thumb = t.video.provider === 'upload'
        ? (t.video.thumbnailKey ? spaces.publicUrl(t.video.thumbnailKey) : null)
        : `https://i.ytimg.com/vi/${t.video.sourceId}/hqdefault.jpg`;
      return { id: t.id, kind: 'video', refId: t.video.id, imageUrl: thumb, text: preview(t.video.title, 90), short: t.video.format === 'short', createdAt: t.createdAt };
    }
    return null;
  }).filter(Boolean);
};

/**
 * Comentário com @menções: deixa só as que valem (gente da comunidade, sem bloqueio) e
 * devolve o texto a gravar e quem avisar.
 */
const prepareMentions = async (user, text) => {
  const ids = mentionedIds(text);
  if (!ids.length) return { text, ids: [] };
  const allowed = await validTargets(user, ids);
  return { text: keepOnly(text, allowed), ids: allowed };
};

/** Avisa quem foi mencionado num comentário (menos quem já recebe o aviso de comentário). */
const notifyMentions = async (user, ids, { skip = [], text, linkId, linkType, where = trKey('num comentário') }) => {
  for (const userId of ids.filter((id) => !skip.includes(id))) {
    await notifyUser(userId, perLang(() => ({
      type: 'mention',
      title: tr('{0} mencionou você {1}', user.name, trData(where)),
      body: preview(plainText(text)),
      linkId,
      linkType,
      push: true,
    })));
  }
};

module.exports = { MAX_TAGS, idsOf, people, validTargets, tagOn, formatTags, TAGS_INCLUDE, untag, ofUser, prepareMentions, notifyMentions };
