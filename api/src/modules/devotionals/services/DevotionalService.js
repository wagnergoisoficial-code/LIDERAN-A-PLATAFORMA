const { NotFoundError } = require('../../../shared/errors/AppError');
const { requireChurch, assertSameChurch, assertLeader, isLeaderOrAdmin, panelsOfUser } = require('../../../shared/utils/church.util');
const { notifyChurch, preview } = require('../../../shared/utils/notifier');
const { perLang, tr } = require('../../../shared/i18n');

const ACTIVE_HOURS = 24;

class DevotionalService {
  constructor(devotionalRepository) {
    this.devotionalRepository = devotionalRepository;
  }

  async createDevotional(dto, user) {
    // O Vértice (conselho jovem) também escreve devocionais, com o selo "Vértice" no feed
    const vertice = panelsOfUser(user).includes('vertice') && !!user.churchId && !isLeaderOrAdmin(user);
    if (!vertice) assertLeader(user, tr('Apenas líderes e o Vértice podem publicar devocionais'));
    const churchId = requireChurch(user);

    const devotional = await this.devotionalRepository.create({
      title: dto.title,
      content: dto.content,
      verse: dto.verse,
      userId: user.id,
      churchId,
      seal: vertice ? 'vertice' : null,
      isActive: true,
      activatedAt: new Date(),
    });

    await notifyChurch(churchId, user.id, perLang(() => ({
      type: 'new_devotional',
      title: tr('Novo devocional: {0}', devotional.title),
      body: devotional.verse || preview(devotional.content),
      linkId: devotional.id,
      linkType: 'devotional',
    })));

    return this.format(devotional, user.id);
  }

  async getAllDevotionals(user) {
    if (!user.churchId) return [];
    const devotionals = await this.devotionalRepository.findAll(user.churchId);
    return devotionals.map((dev) => this.format(dev, user.id));
  }

  async findInChurch(id, user) {
    const devotional = await this.devotionalRepository.findById(id);

    if (!devotional) {
      throw new NotFoundError(tr('Devocional não encontrado'));
    }

    assertSameChurch(user, devotional.churchId, tr('Devocional não encontrado'));
    return devotional;
  }

  async deleteDevotional(id, user) {
    const devotional = await this.findInChurch(id, user);
    if (devotional.userId !== user.id) assertLeader(user, tr('Apenas líderes podem excluir devocionais'));
    return this.devotionalRepository.delete(id);
  }

  async markAsInactive(id, user) {
    const devotional = await this.findInChurch(id, user);
    if (devotional.userId !== user.id) assertLeader(user);
    const updated = await this.devotionalRepository.update(id, { isActive: false });
    return this.format(updated, user.id);
  }

  async reactivateDevotional(id, user) {
    assertLeader(user);
    await this.findInChurch(id, user);
    const updated = await this.devotionalRepository.update(id, {
      isActive: true,
      activatedAt: new Date(),
    });
    return this.format(updated, user.id);
  }

  async toggleLike(id, user) {
    await this.findInChurch(id, user);
    return this.devotionalRepository.toggleLike(id, user.id);
  }

  calculateHoursRemaining(activatedAt) {
    const expiry = new Date(activatedAt).getTime() + ACTIVE_HOURS * 60 * 60 * 1000;
    const hoursRemaining = (expiry - Date.now()) / (1000 * 60 * 60);
    return Math.max(0, Math.ceil(hoursRemaining));
  }

  // Um devocional fica ativo durante 24h após ser publicado ou reativado
  format(devotional, userId) {
    const hoursRemaining = this.calculateHoursRemaining(devotional.activatedAt);
    const shouldBeInactive = hoursRemaining <= 0;
    const { likes, ...rest } = devotional;

    return {
      ...rest,
      hoursRemaining,
      shouldBeInactive,
      isActive: devotional.isActive && !shouldBeInactive,
      likeCount: likes?.length || 0,
      hasLiked: likes?.some((l) => l.userId === userId) || false,
    };
  }
}

module.exports = DevotionalService;
