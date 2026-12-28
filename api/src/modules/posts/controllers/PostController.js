const CreatePostDto = require('../dtos/CreatePostDto');
const { formatTags } = require('../../tags/tag.service');
const { postText } = require('../birthday-text');
const { tr } = require('../../../shared/i18n');

class PostController {
  constructor(postService) {
    this.postService = postService;
  }

  formatPostForResponse(post, userId) {
    const reactionTypes = ['amen', 'praying', 'heart', 'fire', 'strong'];
    const reactionCounts = {};
    reactionTypes.forEach((t) => {
      reactionCounts[t] = post.reactions?.filter((r) => r.type === t).length || 0;
    });
    return {
      id: post.id,
      content: postText(post),
      imageUrl: post.imageUrl,
      isPinned: post.isPinned || false,
      // No topo do feed (fixada, da liderança ou aniversário recente)
      top: !!post.top,
      type: post.type || 'post',
      background: post.background || null,
      sector: post.sector || null,
      churchId: post.churchId,
      churchName: post.church?.name || null,
      location: post.location || null,
      latitude: post.latitude ?? null,
      longitude: post.longitude ?? null,
      donatedAt: post.donatedAt || null,
      userId: post.user?.id,
      userName: post.user?.name,
      userProfileImage: post.user?.profileImage,
      createdAt: post.createdAt,
      reactions: reactionCounts,
      myReactions: post.reactions?.filter((r) => r.userId === userId).map((r) => r.type) || [],
      comments: post.comments?.map((comment) => this.formatComment(comment)) || [],
      // Quem foi marcado na publicação
      tags: formatTags(post.tags),
    };
  }

  formatComment(comment) {
    return {
      id: comment.id,
      content: comment.content,
      userId: comment.user?.id,
      userName: comment.user?.name,
      userProfileImage: comment.user?.profileImage,
      createdAt: comment.createdAt,
    };
  }

  async createPost(req, res, next) {
    try {
      // A imagem só pode vir do upload (nunca de um link enviado pelo cliente)
      const dto = new CreatePostDto({
        content: req.body.content,
        imageUrl: req.uploadedImageUrl || null,
        userId: req.user.id,
        type: req.body.type,
        location: req.body.location,
        latitude: req.body.latitude,
        longitude: req.body.longitude,
        background: req.body.background,
        sector: req.body.sector,
      });

      dto.validate();

      const post = await this.postService.createPost(dto, req.user, req.body.tags);

      res.status(201).json({
        success: true,
        message: tr('Publicação criada'),
        data: this.formatPostForResponse(post, req.user.id),
      });
    } catch (error) {
      next(error);
    }
  }

  async getAllPosts(req, res, next) {
    try {
      const { posts, nextCursor } = await this.postService.getAllPosts(req.user, {
        cursor: req.query.cursor,
        limit: req.query.limit,
      });

      res.status(200).json({
        success: true,
        data: posts.map((post) => this.formatPostForResponse(post, req.user.id)),
        nextCursor,
      });
    } catch (error) {
      next(error);
    }
  }

  async getPostById(req, res, next) {
    try {
      const post = await this.postService.getPostById(req.params.id, req.user);
      res.status(200).json({ success: true, data: this.formatPostForResponse(post, req.user.id) });
    } catch (error) {
      next(error);
    }
  }

  async deletePost(req, res, next) {
    try {
      await this.postService.deletePost(req.params.id, req.user);
      res.json({ success: true, message: tr('Publicação excluída') });
    } catch (error) {
      next(error);
    }
  }

  async setDonated(req, res, next) {
    try {
      const donated = req.body.donated !== false;
      const post = await this.postService.setDonated(req.params.id, donated, req.user);
      res.json({ success: true, message: donated ? tr('Doação marcada como entregue') : tr('Doação disponível de novo'), data: { donatedAt: post.donatedAt } });
    } catch (error) {
      next(error);
    }
  }

  async togglePin(req, res, next) {
    try {
      const isPinned = !!req.body.isPinned;
      await this.postService.togglePin(req.params.id, isPinned, req.user);
      res.json({ success: true, message: isPinned ? tr('Publicação fixada') : tr('Publicação desafixada') });
    } catch (error) {
      next(error);
    }
  }

  async react(req, res, next) {
    try {
      await this.postService.reactToPost(req.params.id, req.user, req.body.type);
      res.json({ success: true, message: tr('Reação adicionada') });
    } catch (error) {
      next(error);
    }
  }

  async unreact(req, res, next) {
    try {
      await this.postService.removeReaction(req.params.id, req.user, req.body.type);
      res.json({ success: true, message: tr('Reação removida') });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = PostController;
