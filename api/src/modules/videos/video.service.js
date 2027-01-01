const { getPrismaClient } = require('../../config/database');
const { AppError, ValidationError, NotFoundError, ConflictError, ForbiddenError } = require('../../shared/errors/AppError');
const { requireChurch, canManageChurch, isLeaderOrAdmin } = require('../../shared/utils/church.util');
const { notifyUsers, notifyUser, notifyChurch, preview } = require('../../shared/utils/notifier');
const { isMinor } = require('../../shared/utils/minor.util');
const points = require('../points/points.service');
const spaces = require('../../shared/utils/spaces.util');
const crypto = require('crypto');
const tags = require('../tags/tag.service');
const { plainText } = require('../../shared/utils/mentions');
const { perLang, tr, trData, trKey } = require('../../shared/i18n');

// As mesmas reações das publicações
const REACTION_TYPES = ['amen', 'praying', 'heart', 'fire', 'strong'];
const MAX_COMMENT = 1000;

// Anúncio é só da liderança (e de quem ela liberou); Culto e Louvor, todos podem enviar
const CATEGORIES = ['anuncio', 'culto', 'louvor'];
const CATEGORY_LABELS = { anuncio: trKey('Anúncio'), culto: trKey('Culto'), louvor: trKey('Louvor') };
const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtube-nocookie.com', 'youtube-nocookie.com'];
const VIDEO_ID = /^[\w-]{11}$/;
const INCLUDE = {
  user: { select: { id: true, name: true, profileImage: true } },
  church: { select: { id: true, name: true, leaderID: true } },
  tags: tags.TAGS_INCLUDE,
};

// Identificador do vídeo a partir dos formatos de link do YouTube (watch, youtu.be, shorts, embed, live)
const youtubeId = (link) => {
  let url;
  try {
    url = new URL(String(link || '').trim());
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || !YOUTUBE_HOSTS.includes(url.hostname)) return null;
  const id = url.hostname === 'youtu.be'
    ? url.pathname.slice(1)
    : url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|embed|live)\/([^/?]+)/)?.[1];
  return VIDEO_ID.test(id || '') ? id : null;
};

// Vídeo do celular: tipos aceitos e limites (o arquivo vai direto para o Spaces)
const UPLOAD_TYPES = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/x-m4v': 'm4v' };
const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
const MAX_THUMB_BYTES = 2 * 1024 * 1024;
const uploadPrefix = (user) => `v/${user.churchId}/${user.id}/`;

// Shorts do YouTube (vídeo em pé): o cartão fica na vertical
const youtubeFormat = (link) => (/youtube\.com\/shorts\//i.test(String(link || '')) ? 'short' : 'video');

// Só o que a comunidade de quem vê pode ver: reações e comentários da sua própria gente
const engagement = (churchId) => (churchId ? {
  reactions: { where: { churchId }, select: { type: true, userId: true } },
  comments: { where: { churchId }, orderBy: { createdAt: 'asc' }, take: 200, include: { user: { select: { id: true, name: true, profileImage: true } } } },
} : {});

// As marcações só aparecem para a comunidade de quem postou (é lá que estão as pessoas marcadas)
const format = (video, viewerId = null, viewerChurchId = null) => ({
  id: video.id,
  title: video.title,
  description: video.description,
  category: video.category,
  provider: video.provider,
  sourceId: video.sourceId,
  format: video.format || 'video',
  ...(video.provider === 'upload' && {
    fileUrl: spaces.publicUrl(video.sourceId),
    thumbnailUrl: video.thumbnailKey ? spaces.publicUrl(video.thumbnailKey) : null,
  }),
  pinnedAt: video.pinnedAt || null,
  status: video.status,
  reason: video.reason,
  createdAt: video.createdAt,
  author: video.user ? { id: video.user.id, name: video.user.name, profileImage: video.user.profileImage } : null,
  church: video.church ? { id: video.church.id, name: video.church.name } : null,
  reactions: REACTION_TYPES.reduce((acc, t) => ({ ...acc, [t]: (video.reactions || []).filter((r) => r.type === t).length }), {}),
  myReactions: (video.reactions || []).filter((r) => r.userId === viewerId).map((r) => r.type),
  comments: (video.comments || []).map((c) => ({
    id: c.id, content: c.content, createdAt: c.createdAt, userId: c.userId,
    userName: c.user?.name || tr('Alguém'), userProfileImage: c.user?.profileImage || null,
  })),
  tags: viewerChurchId && video.churchId === viewerChurchId ? tags.formatTags(video.tags) : [],
});

// Vídeos: a liderança (e quem ela liberou) posta direto e a mocidade recebe aviso no celular;
// os outros da comunidade enviam e o líder aprova; aprovados aparecem para todas as comunidades
class VideoService {
  get prisma() {
    return getPrismaClient();
  }

  // O que a pessoa pode fazer com vídeos: postar direto (e anúncio) e fixar no topo
  async rights(user) {
    const leader = isLeaderOrAdmin(user) && !!user.churchId;
    let liberated = false;
    if (!leader && user.churchId) {
      const me = await this.prisma.user.findUnique({ where: { id: user.id }, select: { canPostVideo: true } });
      liberated = !!me?.canPostVideo;
    }
    // Todos da comunidade postam vídeo direto (sem aprovação). Anúncio e o aviso no celular da mocidade
    // continuam só para a liderança e para quem ela liberou.
    const member = !!user.churchId && ['member', 'leader', 'admin'].includes(user.role);
    return { direct: member || leader || liberated, announce: leader || liberated, pin: leader, manage: leader, upload: spaces.configured() };
  }

  async list(user) {
    const approved = await this.prisma.video.findMany({
      where: { status: 'approved' },
      include: { ...INCLUDE, ...engagement(user.churchId) },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    // Líderes veem o que espera aprovação na comunidade deles; os outros, o que enviaram
    const waiting = !user.churchId && user.role !== 'admin' ? [] : await this.prisma.video.findMany({
      where: isLeaderOrAdmin(user)
        ? { status: 'pending', ...(user.role !== 'admin' && { churchId: user.churchId }) }
        : { userId: user.id, status: { in: ['pending', 'rejected'] } },
      include: INCLUDE,
      orderBy: { createdAt: 'asc' },
    });
    return {
      videos: approved.map((v) => format(v, user.id, user.churchId)),
      waiting: waiting.map((v) => format(v, user.id, user.churchId)),
      can: await this.rights(user),
    };
  }

  /** Links assinados para o celular enviar o vídeo (e a capa) direto para o Spaces. */
  async uploadSlot(user, { contentType, size, thumbnail } = {}) {
    requireChurch(user);
    if (!spaces.configured()) throw new ValidationError(tr('O envio de vídeo do celular ainda não foi ligado. Use um link do YouTube.'));
    const ext = UPLOAD_TYPES[String(contentType || '').toLowerCase()];
    if (!ext) throw new ValidationError(tr('Este arquivo não é um vídeo que a Fourux aceita (MP4, MOV ou WebM).'));
    const bytes = Number(size);
    if (!Number.isFinite(bytes) || bytes <= 0) throw new ValidationError(tr('Não deu para ler o tamanho do vídeo'));
    if (bytes > MAX_VIDEO_BYTES) throw new ValidationError(tr('O vídeo passa de 200 MB. Corte o vídeo ou envie para o YouTube e cole o link.'));
    const base = `${uploadPrefix(user)}${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    const video = { key: `${base}.${ext}`, contentType: String(contentType).toLowerCase() };
    try {
      const slot = { video: { ...video, url: await spaces.uploadUrl(video.key, video.contentType) } };
      if (thumbnail) slot.thumbnail = { key: `${base}.jpg`, contentType: 'image/jpeg', url: await spaces.uploadUrl(`${base}.jpg`, 'image/jpeg') };
      return slot;
    } catch (error) {
      // Chave errada, bucket com nome ocupado ou Spaces fora do ar: a pessoa recebe um aviso simples
      console.error('Spaces: não foi possível preparar o envio do vídeo:', error?.name, error?.message);
      throw new AppError(tr('Não foi possível preparar o envio do vídeo agora. Tente de novo ou use um link do YouTube.'), 503);
    }
  }

  // Confere o vídeo que o celular enviou: é desta pessoa, existe e respeita o tamanho
  async checkUpload(user, upload) {
    const prefix = uploadPrefix(user);
    const key = typeof upload?.key === 'string' ? upload.key : '';
    const thumb = typeof upload?.thumbnailKey === 'string' ? upload.thumbnailKey : null;
    if (!key.startsWith(prefix) || key.includes('..') || (thumb && (!thumb.startsWith(prefix) || thumb.includes('..')))) {
      throw new ValidationError(tr('Envio de vídeo inválido. Escolha o vídeo de novo.'));
    }
    const file = await spaces.head(key);
    if (!file) throw new ValidationError(tr('O vídeo não terminou de enviar. Tente de novo.'));
    if (file.size > MAX_VIDEO_BYTES) {
      await spaces.remove(key);
      throw new ValidationError(tr('O vídeo passa de 200 MB. Corte o vídeo ou envie para o YouTube e cole o link.'));
    }
    let thumbnailKey = null;
    if (thumb) {
      const pic = await spaces.head(thumb);
      if (pic && pic.size <= MAX_THUMB_BYTES) thumbnailKey = thumb;
      else if (pic) await spaces.remove(thumb);
    }
    // O vídeo e a capa ficam abertos para tocar no feed
    await spaces.makePublic(key);
    if (thumbnailKey) await spaces.makePublic(thumbnailKey).catch(() => { thumbnailKey = null; });
    return { key, thumbnailKey, size: file.size };
  }

  async create(user, { url, title, description, category, pin, upload, tags: tagIds }) {
    const churchId = requireChurch(user);
    const uploaded = upload ? await this.checkUpload(user, upload) : null;
    const sourceId = uploaded ? uploaded.key : youtubeId(url);
    if (!sourceId) throw new ValidationError(tr('Cole o link de um vídeo do YouTube'));
    const name = typeof title === 'string' ? title.trim() : '';
    if (name.length < 3 || name.length > 120) throw new ValidationError(tr('O título deve ter entre 3 e 120 caracteres'));
    if (!CATEGORIES.includes(category)) throw new ValidationError(tr('Escolha a categoria: Anúncio, Culto ou Louvor'));
    const can = await this.rights(user);
    if (category === 'anuncio' && !can.announce) throw new ForbiddenError(tr('Só a liderança posta anúncio. Escolha Culto ou Louvor.'));
    const about = typeof description === 'string' ? description.trim().slice(0, 1000) : '';

    const repeated = uploaded ? null : await this.prisma.video.findFirst({
      where: { churchId, sourceId, status: { in: ['pending', 'approved'] } },
    });
    if (repeated) throw new ConflictError(tr('Este vídeo já foi enviado nesta comunidade'));

    // A liderança e quem ela liberou não esperam por ninguém
    const leader = can.direct;
    const pinned = !!pin && can.pin;
    const video = await this.prisma.video.create({
      data: {
        title: name,
        description: about || null,
        category,
        sourceId,
        ...(uploaded
          ? { provider: 'upload', thumbnailKey: uploaded.thumbnailKey, fileSize: uploaded.size, format: upload.portrait ? 'short' : 'video' }
          : { format: youtubeFormat(url) }),
        churchId,
        userId: user.id,
        status: leader ? 'approved' : 'pending',
        ...(leader && { reviewedById: user.id, reviewedAt: new Date() }),
        ...(pinned && { pinnedAt: new Date(), pinnedById: user.id }),
      },
      include: INCLUDE,
    });

    if (can.announce) {
      // Aviso no celular para a mocidade da comunidade de quem postou
      await notifyChurch(churchId, user.id, perLang(() => ({
        type: 'video_new',
        title: tr('Novo vídeo da liderança: {0}', preview(name, 70)),
        body: tr('{0} · toque para assistir na Fourux', trData(CATEGORY_LABELS[category])),
        linkId: video.id,
        linkType: 'video',
        push: true,
        tag: `video-${video.id}`,
      })));
    } else {
      // O vídeo do jovem já está no ar: a liderança só fica sabendo (e pode apagar se precisar)
      const leaders = await this.prisma.user.findMany({
        where: { OR: [{ id: video.church.leaderID || undefined }, { churchId, role: 'leader' }] },
        select: { id: true },
      });
      await notifyUsers(leaders.map((l) => l.id).filter((id) => id !== user.id), perLang(() => ({
        type: video.status === 'approved' ? 'video_new' : 'video_pending',
        title: video.status === 'approved' ? tr('{0} postou um vídeo', user.name) : tr('Vídeo para aprovar'),
        body: name,
        linkId: video.id,
        linkType: 'video',
      })));
    }
    // Marcar pessoas: o aviso só vale para vídeo que já está no ar
    if (tagIds && video.status === 'approved') {
      const made = await tags.tagOn(user, 'video', video.id, tagIds, { label: name });
      if (made.length) video.tags = made.map((t) => ({ id: t.id, user: { id: t.userId, name: t.name } }));
    }
    return format(video, user.id, churchId);
  }

  async findManageable(user, id) {
    const video = await this.prisma.video.findUnique({ where: { id }, include: INCLUDE });
    if (!video) throw new NotFoundError(tr('Vídeo não encontrado'));
    if (!canManageChurch(user, video.church)) throw new ForbiddenError(tr('Só os líderes da comunidade de quem enviou podem decidir sobre este vídeo'));
    return video;
  }

  async review(user, id, { status, reason }) {
    if (!['approved', 'rejected'].includes(status)) throw new ValidationError(tr('Decisão inválida'));
    const video = await this.findManageable(user, id);
    const note = typeof reason === 'string' ? reason.trim().slice(0, 500) : '';

    const updated = await this.prisma.video.update({
      where: { id },
      data: { status, reason: status === 'rejected' ? note || null : null, reviewedById: user.id, reviewedAt: new Date() },
      include: INCLUDE,
    });
    if (status === 'rejected' && video.provider === 'upload') {
      await spaces.remove(video.sourceId);
      await spaces.remove(video.thumbnailKey);
    }
    if (video.userId !== user.id) {
      await notifyUser(video.userId, perLang(() => (status === 'approved'
        ? { type: 'video_approved', title: tr('Vídeo aprovado'), body: tr('{0} já aparece para todas as comunidades', video.title), linkId: id, linkType: 'video' }
        : { type: 'video_rejected', title: tr('Vídeo recusado'), body: note || video.title, linkId: id, linkType: 'video' })));
    }
    return format(updated, user.id, user.churchId);
  }

  // Fixar no topo (até a liderança tirar): só a liderança da comunidade de quem postou
  async pin(user, id, pinned) {
    const video = await this.findManageable(user, String(id));
    if (video.status !== 'approved') throw new ValidationError(tr('Só dá para fixar um vídeo publicado'));
    const updated = await this.prisma.video.update({
      where: { id: video.id },
      data: pinned ? { pinnedAt: new Date(), pinnedById: user.id } : { pinnedAt: null, pinnedById: null },
      include: { ...INCLUDE, ...engagement(user.churchId) },
    });
    return format(updated, user.id, user.churchId);
  }

  /* ─── Quem a liderança liberou para postar direto ───────── */

  async manageableChurch(user) {
    const church = await this.prisma.church.findUnique({ where: { id: requireChurch(user) } });
    if (!church || !canManageChurch(user, church)) throw new ForbiddenError(tr('Só a liderança desta comunidade libera quem posta vídeo'));
    return church;
  }

  async posters(user) {
    const church = await this.manageableChurch(user);
    return this.prisma.user.findMany({
      where: { churchId: church.id, canPostVideo: true },
      select: { id: true, name: true, profileImage: true },
      orderBy: { name: 'asc' },
    });
  }

  async setPoster(user, memberId, allowed) {
    const church = await this.manageableChurch(user);
    const member = await this.prisma.user.findFirst({
      where: { id: String(memberId), churchId: church.id },
      select: { id: true, name: true, role: true, status: true, birthDate: true, age: true, canPostVideo: true },
    });
    if (!member) throw new NotFoundError(tr('Membro não encontrado nesta comunidade'));
    const allow = allowed === true;
    if (allow && member.role !== 'member') throw new ValidationError(tr('Os líderes já postam vídeo direto'));
    if (allow && (member.status !== 'active' || isMinor(member))) throw new ValidationError(tr('Só membros adultos e ativos podem postar vídeo direto'));
    if (member.canPostVideo !== allow) {
      await this.prisma.user.update({ where: { id: member.id }, data: { canPostVideo: allow } });
      if (allow) {
        await notifyUser(member.id, perLang(() => ({
          type: 'video_poster', title: tr('Você pode postar vídeos'), body: tr('A liderança liberou: seus vídeos aparecem direto, sem esperar aprovação.'), linkType: 'video',
        })));
      }
    }
    return { id: member.id, name: member.name, canPostVideo: allow };
  }

  /* ─── Reações e comentários ─────────────────────────────── */

  // Vídeo aprovado que a pessoa pode ver (todas as comunidades veem os aprovados)
  async findApproved(user, id) {
    requireChurch(user);
    const video = await this.prisma.video.findUnique({ where: { id: String(id) }, select: { id: true, title: true, userId: true, churchId: true, status: true } });
    if (!video || video.status !== 'approved') throw new NotFoundError(tr('Vídeo não encontrado'));
    return video;
  }

  async react(user, id, type) {
    if (!REACTION_TYPES.includes(type)) throw new ValidationError(tr('Reação inválida'));
    const video = await this.findApproved(user, id);
    const before = await this.prisma.videoReaction.count({ where: { videoId: video.id, userId: user.id } });
    try {
      await this.prisma.videoReaction.create({ data: { videoId: video.id, userId: user.id, type, churchId: user.churchId } });
    } catch (error) {
      if (error?.code !== 'P2002') throw error;
    }
    // Curtir o vídeo (ou reel) de alguém: o mesmo ponto de curtir no feed, uma vez por vídeo
    if (before === 0 && video.userId !== user.id) await points.award({ userId: user.id, action: 'curtida', refId: `video:${video.id}` });
    // Só a primeira reação de cada pessoa avisa quem enviou, e só dentro da mesma comunidade
    if (before === 0 && video.userId !== user.id && video.churchId === user.churchId) {
      await notifyUser(video.userId, perLang(() => ({
        type: 'reaction', title: tr('{0} reagiu ao seu vídeo', user.name), body: preview(video.title), linkId: video.id, linkType: 'video',
      })));
    }
    return { reacted: true };
  }

  async unreact(user, id, type) {
    if (!REACTION_TYPES.includes(type)) throw new ValidationError(tr('Reação inválida'));
    const video = await this.findApproved(user, id);
    await this.prisma.videoReaction.deleteMany({ where: { videoId: video.id, userId: user.id, type } });
    return { reacted: false };
  }

  async comment(user, id, content) {
    const typed = typeof content === 'string' ? content.trim() : '';
    if (!typed) throw new ValidationError(tr('Escreva um comentário'));
    if (plainText(typed).length > MAX_COMMENT || typed.length > MAX_COMMENT * 2) throw new ValidationError(tr('O comentário pode ter no máximo {0} caracteres', MAX_COMMENT));
    const video = await this.findApproved(user, id);
    // @menções: só gente da comunidade de quem comenta
    const mention = await tags.prepareMentions(user, typed);
    const text = mention.text;
    const c = await this.prisma.videoComment.create({
      data: { videoId: video.id, userId: user.id, churchId: user.churchId, content: text },
      include: { user: { select: { id: true, name: true, profileImage: true } } },
    });
    if (video.userId !== user.id) {
      // Mesmo ponto de comentar a publicação de alguém
      await points.award({ userId: user.id, action: 'comentario', refId: c.id });
      if (video.churchId === user.churchId) {
        await notifyUser(video.userId, perLang(() => ({
          type: 'new_comment', title: tr('{0} comentou seu vídeo', user.name), body: preview(plainText(text)), linkId: video.id, linkType: 'video', friend: user,
        })));
      }
    }
    await tags.notifyMentions(user, mention.ids, { skip: video.churchId === user.churchId ? [video.userId] : [], text, linkId: video.id, linkType: 'tag_video' });
    return { id: c.id, content: c.content, createdAt: c.createdAt, userId: c.userId, userName: c.user?.name, userProfileImage: c.user?.profileImage || null };
  }

  // Quem comentou ou a liderança da comunidade de quem comentou
  async deleteComment(user, id, commentId) {
    const c = await this.prisma.videoComment.findUnique({ where: { id: String(commentId) } });
    if (!c || c.videoId !== id) throw new NotFoundError(tr('Comentário não encontrado'));
    if (user.role !== 'admin' && c.churchId !== user.churchId) throw new NotFoundError(tr('Comentário não encontrado'));
    if (c.userId !== user.id && !isLeaderOrAdmin(user)) throw new ForbiddenError(tr('Você só pode excluir os seus comentários'));
    await this.prisma.videoComment.delete({ where: { id: c.id } });
    await points.revoke({ userId: c.userId, action: 'comentario', refId: c.id });
    return { removed: true };
  }

  async remove(user, id) {
    const video = await this.prisma.video.findUnique({ where: { id }, include: INCLUDE });
    if (!video) throw new NotFoundError(tr('Vídeo não encontrado'));
    if (video.userId !== user.id && !canManageChurch(user, video.church)) {
      throw new ForbiddenError(tr('Só quem enviou o vídeo ou os líderes da comunidade o podem apagar'));
    }
    await this.prisma.video.delete({ where: { id } });
    if (video.provider === 'upload') {
      await spaces.remove(video.sourceId);
      await spaces.remove(video.thumbnailKey);
    }
  }
}

module.exports = new VideoService();
module.exports.youtubeId = youtubeId;
module.exports.youtubeFormat = youtubeFormat;
module.exports.CATEGORIES = CATEGORIES;
module.exports.REACTION_TYPES = REACTION_TYPES;
module.exports.MAX_VIDEO_BYTES = MAX_VIDEO_BYTES;
