const { NotFoundError, ValidationError, ForbiddenError } = require('../../../shared/errors/AppError');
const { isMinor } = require('../../../shared/utils/minor.util');
const {
  requireChurch,
  assertSameChurch,
  assertOwnerOrLeader,
  assertLeader,
} = require('../../../shared/utils/church.util');
const { notifyChurch, notifyUser, preview } = require('../../../shared/utils/notifier');
const { pageSize } = require('../../../shared/utils/query.util');
const { dueBirthdays } = require('../../../shared/utils/birthday.util');
const points = require('../../points/points.service');
const { getPrismaClient } = require('../../../config/database');
const { SECTORS, canPostAs } = require('../../../shared/utils/sector.util');
const tags = require('../../tags/tag.service');
const { plainText } = require('../../../shared/utils/mentions');
const { storedBirthday, postText } = require('../birthday-text');
const { perLang, tr, trData } = require('../../../shared/i18n');


const REACTION_TYPES = ['amen', 'praying', 'heart', 'fire', 'strong'];

class PostService {
  constructor(postRepository, commentRepository) {
    this.postRepository = postRepository;
    this.commentRepository = commentRepository;
  }

  async createPost(createPostDto, user, tagIds = null) {
    const churchId = requireChurch(user);
    const donation = createPostDto.isDonation;

    // A doação mostra o local a todas as comunidades: um menor não pode expor onde está
    if (donation && isMinor(user)) {
      throw new ForbiddenError(tr('Menores de idade não podem publicar doações. Peça ajuda ao seu responsável ou ao líder.'));
    }

    // Post em nome do setor: só quem é do setor (ou a liderança)
    const sector = createPostDto.sector || null;
    if (sector) {
      const church = await getPrismaClient().church.findUnique({ where: { id: churchId }, select: { id: true, leaderID: true } });
      if (!canPostAs(user, church, sector)) throw new ForbiddenError(tr('Só quem é do setor {0} posta em nome dele', trData(SECTORS[sector].label)));
    }

    const post = await this.postRepository.create({
      content: createPostDto.content,
      imageUrl: createPostDto.imageUrl,
      userId: user.id,
      churchId,
      background: createPostDto.background,
      ...(sector && { sector }),
      ...(donation && {
        type: 'donation',
        location: createPostDto.location,
        latitude: createPostDto.latitude,
        longitude: createPostDto.longitude,
      }),
    });

    await notifyChurch(churchId, user.id, perLang(() => ({
      type: 'new_post',
      title: sector ? tr('{0} publicou no feed', trData(SECTORS[sector].label)) : donation ? tr('{0} publicou uma doação', user.name) : tr('{0} publicou no feed', user.name),
      body: preview(post.content) || tr('Nova imagem compartilhada'),
      linkId: post.id,
      linkType: 'post',
      push: !!sector,
    })));
    // Post do setor é oficial: não conta para o campeonato
    if (!sector) await points.award({ userId: user.id, action: 'publicacao', refId: post.id });

    // Marcar pessoas: cada uma recebe aviso no celular; a publicação volta já com as marcações
    if (!donation && tagIds) {
      const made = await tags.tagOn(user, 'post', post.id, tagIds, { photo: !!post.imageUrl, label: post.content });
      if (made.length) return (await this.postRepository.findById(post.id)) || post;
    }
    return post;
  }

  // Feed paginado: a primeira página traz também as publicações fixadas
  async getAllPosts(user, { cursor, limit } = {}) {
    if (!user.churchId) return { posts: [], nextCursor: null };
    if (!cursor) await this.publishBirthdays(user.churchId);
    const [hidden, leaderIds] = await Promise.all([
      this.postRepository.blockedIds(user.id),
      this.postRepository.leaderIds(user.churchId),
    ]);
    return this.postRepository.findPage(user.churchId, hidden, { cursor, limit: pageSize(limit), leaderIds });
  }

  // Na véspera, a plataforma avisa no feed quem faz anos (sem cron: corre quando alguém abre o feed)
  async publishBirthdays(churchId) {
    const due = dueBirthdays(await this.postRepository.birthdayMembers(churchId));
    for (const { member, year, tomorrow } of due) {
      await this.postRepository.createBirthdayPost({
        userId: member.id,
        churchId,
        year,
        content: storedBirthday(member.name, tomorrow),
      });
    }
  }

  async getPostById(id, user) {
    const hidden = user ? await this.postRepository.blockedIds(user.id) : [];
    const post = await this.postRepository.findById(id, hidden);

    if (!post) {
      throw new NotFoundError(tr('Publicação não encontrada'));
    }

    if (user) assertSameChurch(user, post.churchId, tr('Publicação não encontrada'));

    return post;
  }

  async addComment(createCommentDto, user) {
    const post = await this.getPostById(createCommentDto.postId, user);

    // @menções: só valem as pessoas da comunidade (as outras viram texto simples)
    const mention = await tags.prepareMentions(user, createCommentDto.content);
    const comment = await this.commentRepository.create({
      content: mention.text,
      postId: post.id,
      userId: user.id,
    });

    // Ponto só por comentar a publicação de outra pessoa
    if (post.userId !== user.id) await points.award({ userId: user.id, action: 'comentario', refId: comment.id });
    if (post.userId !== user.id) {
      await notifyUser(post.userId, perLang(() => ({
        type: 'new_comment',
        title: tr('{0} comentou sua publicação', user.name),
        body: preview(plainText(comment.content)),
        linkId: post.id,
        linkType: 'post',
        friend: user,
      })));
    }
    await tags.notifyMentions(user, mention.ids, { skip: [post.userId], text: comment.content, linkId: post.id, linkType: 'tag_post' });

    return comment;
  }

  async deleteComment(postId, commentId, user) {
    const comment = await this.commentRepository.findById(commentId);

    if (!comment || comment.postId !== postId) {
      throw new NotFoundError(tr('Comentário não encontrado'));
    }

    assertSameChurch(user, comment.post.churchId, tr('Comentário não encontrado'));
    assertOwnerOrLeader(user, comment.userId, tr('Você só pode excluir os seus comentários'));

    const removed = await this.commentRepository.delete(commentId);
    await points.revoke({ userId: comment.userId, action: 'comentario', refId: commentId });
    return removed;
  }

  async deletePost(id, user) {
    const post = await this.getPostById(id, user);
    assertOwnerOrLeader(user, post.userId, tr('Você só pode excluir as suas publicações'));
    const removed = await this.postRepository.delete(id);
    await points.revoke({ userId: post.userId, action: 'publicacao', refId: id });
    return removed;
  }

  // Só quem doa (ou um líder da comunidade dele) marca a doação como entregue
  async setDonated(id, donated, user) {
    const post = await this.getPostById(id, user);
    if (post.type !== 'donation') throw new ValidationError(tr('Esta publicação não é uma doação'));
    assertOwnerOrLeader(user, post.userId, tr('Só quem publicou a doação a pode marcar como doada'));
    return this.postRepository.update(id, { donatedAt: donated ? new Date() : null });
  }

  async togglePin(id, isPinned, user) {
    assertLeader(user, tr('Apenas líderes podem fixar publicações'));
    await this.getPostById(id, user);
    return this.postRepository.togglePin(id, isPinned);
  }

  async reactToPost(postId, user, type) {
    if (!REACTION_TYPES.includes(type)) {
      throw new ValidationError(tr('Reação inválida'));
    }

    const post = await this.getPostById(postId, user);
    const previous = await this.postRepository.countUserReactions(postId, user.id);
    const reaction = await this.postRepository.upsertReaction(postId, user.id, type);

    // Curtir a publicação de alguém: 1 ponto, uma vez por publicação (descurtir e curtir de novo não soma)
    if (previous === 0 && post.userId !== user.id) await points.award({ userId: user.id, action: 'curtida', refId: post.id });

    // Só a primeira reação de cada pessoa gera notificação
    if (previous === 0 && post.userId !== user.id) {
      await notifyUser(post.userId, perLang(() => ({
        type: 'reaction',
        title: tr('{0} reagiu à sua publicação', user.name),
        body: preview(postText(post)) || tr('Sua imagem recebeu uma reação'),
        linkId: post.id,
        linkType: 'post',
      })));
    }

    return reaction;
  }

  async removeReaction(postId, user, type) {
    if (!REACTION_TYPES.includes(type)) {
      throw new ValidationError(tr('Reação inválida'));
    }

    await this.getPostById(postId, user);
    return this.postRepository.deleteReaction(postId, user.id, type);
  }
}

PostService.REACTION_TYPES = REACTION_TYPES;

module.exports = PostService;
