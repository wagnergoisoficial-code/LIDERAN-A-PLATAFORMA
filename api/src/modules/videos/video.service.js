const { getPrismaClient } = require('../../config/database');
const { ValidationError, NotFoundError, ConflictError, ForbiddenError } = require('../../shared/errors/AppError');
const { requireChurch, canManageChurch, isLeaderOrAdmin } = require('../../shared/utils/church.util');
const { notifyUsers, notifyUser, preview } = require('../../shared/utils/notifier');
const points = require('../points/points.service');

// As mesmas reações das publicações
const REACTION_TYPES = ['amen', 'praying', 'heart', 'fire', 'strong'];
const MAX_COMMENT = 1000;

const CATEGORIES = ['pregacao', 'hino', 'membro'];
const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtube-nocookie.com', 'youtube-nocookie.com'];
const VIDEO_ID = /^[\w-]{11}$/;
const INCLUDE = {
  user: { select: { id: true, name: true, profileImage: true } },
  church: { select: { id: true, name: true, leaderID: true } },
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

// Só o que a comunidade de quem vê pode ver: reações e comentários da sua própria gente
const engagement = (churchId) => (churchId ? {
  reactions: { where: { churchId }, select: { type: true, userId: true } },
  comments: { where: { churchId }, orderBy: { createdAt: 'asc' }, take: 200, include: { user: { select: { id: true, name: true, profileImage: true } } } },
} : {});

const format = (video, viewerId = null) => ({
  id: video.id,
  title: video.title,
  description: video.description,
  category: video.category,
  provider: video.provider,
  sourceId: video.sourceId,
  status: video.status,
  reason: video.reason,
  createdAt: video.createdAt,
  author: video.user ? { id: video.user.id, name: video.user.name, profileImage: video.user.profileImage } : null,
  church: video.church ? { id: video.church.id, name: video.church.name } : null,
  reactions: REACTION_TYPES.reduce((acc, t) => ({ ...acc, [t]: (video.reactions || []).filter((r) => r.type === t).length }), {}),
  myReactions: (video.reactions || []).filter((r) => r.userId === viewerId).map((r) => r.type),
  comments: (video.comments || []).map((c) => ({
    id: c.id, content: c.content, createdAt: c.createdAt, userId: c.userId,
    userName: c.user?.name || 'Alguém', userProfileImage: c.user?.profileImage || null,
  })),
});

// Vídeos: quem é da comunidade envia; o líder aprova; aprovados aparecem para todas as comunidades
class VideoService {
  get prisma() {
    return getPrismaClient();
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
    return { videos: approved.map((v) => format(v, user.id)), waiting: waiting.map((v) => format(v, user.id)) };
  }

  async create(user, { url, title, description, category }) {
    const churchId = requireChurch(user);
    const sourceId = youtubeId(url);
    if (!sourceId) throw new ValidationError('Cole o link de um vídeo do YouTube');
    const name = typeof title === 'string' ? title.trim() : '';
    if (name.length < 3 || name.length > 120) throw new ValidationError('O título deve ter entre 3 e 120 caracteres');
    if (!CATEGORIES.includes(category)) throw new ValidationError('Escolha o tipo do vídeo');
    const about = typeof description === 'string' ? description.trim().slice(0, 1000) : '';

    const repeated = await this.prisma.video.findFirst({
      where: { churchId, sourceId, status: { in: ['pending', 'approved'] } },
    });
    if (repeated) throw new ConflictError('Este vídeo já foi enviado nesta comunidade');

    // O vídeo do líder não espera por ninguém: é ele quem aprova
    const leader = isLeaderOrAdmin(user);
    const video = await this.prisma.video.create({
      data: {
        title: name,
        description: about || null,
        category,
        sourceId,
        churchId,
        userId: user.id,
        status: leader ? 'approved' : 'pending',
        ...(leader && { reviewedById: user.id, reviewedAt: new Date() }),
      },
      include: INCLUDE,
    });

    if (!leader) {
      const leaders = await this.prisma.user.findMany({
        where: { OR: [{ id: video.church.leaderID || undefined }, { churchId, role: 'leader' }] },
        select: { id: true },
      });
      await notifyUsers(leaders.map((l) => l.id).filter((id) => id !== user.id), {
        type: 'video_pending',
        title: 'Vídeo para aprovar',
        body: `${user.name}: ${name}`,
        linkId: video.id,
        linkType: 'video',
      });
    }
    return format(video);
  }

  async findManageable(user, id) {
    const video = await this.prisma.video.findUnique({ where: { id }, include: INCLUDE });
    if (!video) throw new NotFoundError('Vídeo não encontrado');
    if (!canManageChurch(user, video.church)) throw new ForbiddenError('Só os líderes da comunidade de quem enviou podem decidir sobre este vídeo');
    return video;
  }

  async review(user, id, { status, reason }) {
    if (!['approved', 'rejected'].includes(status)) throw new ValidationError('Decisão inválida');
    const video = await this.findManageable(user, id);
    const note = typeof reason === 'string' ? reason.trim().slice(0, 500) : '';

    const updated = await this.prisma.video.update({
      where: { id },
      data: { status, reason: status === 'rejected' ? note || null : null, reviewedById: user.id, reviewedAt: new Date() },
      include: INCLUDE,
    });
    if (video.userId !== user.id) {
      await notifyUser(video.userId, status === 'approved'
        ? { type: 'video_approved', title: 'Vídeo aprovado', body: `${video.title} já aparece para todas as comunidades`, linkId: id, linkType: 'video' }
        : { type: 'video_rejected', title: 'Vídeo recusado', body: note || video.title, linkId: id, linkType: 'video' });
    }
    return format(updated);
  }

  /* ─── Reações e comentários ─────────────────────────────── */

  // Vídeo aprovado que a pessoa pode ver (todas as comunidades veem os aprovados)
  async findApproved(user, id) {
    requireChurch(user);
    const video = await this.prisma.video.findUnique({ where: { id: String(id) }, select: { id: true, title: true, userId: true, churchId: true, status: true } });
    if (!video || video.status !== 'approved') throw new NotFoundError('Vídeo não encontrado');
    return video;
  }

  async react(user, id, type) {
    if (!REACTION_TYPES.includes(type)) throw new ValidationError('Reação inválida');
    const video = await this.findApproved(user, id);
    const before = await this.prisma.videoReaction.count({ where: { videoId: video.id, userId: user.id } });
    try {
      await this.prisma.videoReaction.create({ data: { videoId: video.id, userId: user.id, type, churchId: user.churchId } });
    } catch (error) {
      if (error?.code !== 'P2002') throw error;
    }
    // Só a primeira reação de cada pessoa avisa quem enviou, e só dentro da mesma comunidade
    if (before === 0 && video.userId !== user.id && video.churchId === user.churchId) {
      await notifyUser(video.userId, {
        type: 'reaction', title: `${user.name} reagiu ao seu vídeo`, body: preview(video.title), linkId: video.id, linkType: 'video',
      });
    }
    return { reacted: true };
  }

  async unreact(user, id, type) {
    if (!REACTION_TYPES.includes(type)) throw new ValidationError('Reação inválida');
    const video = await this.findApproved(user, id);
    await this.prisma.videoReaction.deleteMany({ where: { videoId: video.id, userId: user.id, type } });
    return { reacted: false };
  }

  async comment(user, id, content) {
    const text = typeof content === 'string' ? content.trim() : '';
    if (!text) throw new ValidationError('Escreva um comentário');
    if (text.length > MAX_COMMENT) throw new ValidationError(`O comentário pode ter no máximo ${MAX_COMMENT} caracteres`);
    const video = await this.findApproved(user, id);
    const c = await this.prisma.videoComment.create({
      data: { videoId: video.id, userId: user.id, churchId: user.churchId, content: text },
      include: { user: { select: { id: true, name: true, profileImage: true } } },
    });
    if (video.userId !== user.id) {
      // Mesmo ponto de comentar a publicação de alguém
      await points.award({ userId: user.id, action: 'comentario', refId: c.id });
      if (video.churchId === user.churchId) {
        await notifyUser(video.userId, {
          type: 'new_comment', title: `${user.name} comentou seu vídeo`, body: preview(text), linkId: video.id, linkType: 'video',
        });
      }
    }
    return { id: c.id, content: c.content, createdAt: c.createdAt, userId: c.userId, userName: c.user?.name, userProfileImage: c.user?.profileImage || null };
  }

  // Quem comentou ou a liderança da comunidade de quem comentou
  async deleteComment(user, id, commentId) {
    const c = await this.prisma.videoComment.findUnique({ where: { id: String(commentId) } });
    if (!c || c.videoId !== id) throw new NotFoundError('Comentário não encontrado');
    if (user.role !== 'admin' && c.churchId !== user.churchId) throw new NotFoundError('Comentário não encontrado');
    if (c.userId !== user.id && !isLeaderOrAdmin(user)) throw new ForbiddenError('Você só pode excluir os seus comentários');
    await this.prisma.videoComment.delete({ where: { id: c.id } });
    await points.revoke({ userId: c.userId, action: 'comentario', refId: c.id });
    return { removed: true };
  }

  async remove(user, id) {
    const video = await this.prisma.video.findUnique({ where: { id }, include: INCLUDE });
    if (!video) throw new NotFoundError('Vídeo não encontrado');
    if (video.userId !== user.id && !canManageChurch(user, video.church)) {
      throw new ForbiddenError('Só quem enviou o vídeo ou os líderes da comunidade o podem apagar');
    }
    await this.prisma.video.delete({ where: { id } });
  }
}

module.exports = new VideoService();
module.exports.youtubeId = youtubeId;
module.exports.REACTION_TYPES = REACTION_TYPES;
