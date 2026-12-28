const { isLeaderOrAdmin, panelsOfUser } = require('../../../shared/utils/church.util');
const { tr } = require('../../../shared/i18n');

const seesAnonymousNames = (user) => isLeaderOrAdmin(user) || panelsOfUser(user).includes('vice_lider');

class PrayerController {
  constructor(prayerService) {
    this.prayerService = prayerService;
  }

  // Pedido anônimo: o nome só vai para quem pediu e para a liderança (líder e vice-líder)
  format(pr, viewer) {
    const userId = viewer?.id;
    const hidden = !!pr.anonymous && pr.userId !== userId && !seesAnonymousNames(viewer);
    return {
      id: pr.id,
      title: pr.title,
      content: pr.content,
      isAnswered: pr.isAnswered,
      background: pr.background || null,
      anonymous: !!pr.anonymous,
      userId: hidden ? null : pr.userId,
      authorName: hidden ? null : pr.author?.name || null,
      authorProfileImage: hidden ? null : pr.author?.profileImage || null,
      isMine: pr.userId === userId,
      prayCount: pr.prayers?.length || 0,
      hasPrayed: pr.prayers?.some(p => p.userId === userId) || false,
      prayingNames: (pr.prayers || []).slice(0, 5).map(p => p.user?.name).filter(Boolean),
      createdAt: pr.createdAt,
    };
  }

  async create(req, res, next) {
    try {
      const pr = await this.prayerService.create(req.body, req.user);
      res.status(201).json({ success: true, message: tr('Pedido de oração enviado'), data: this.format(pr, req.user) });
    } catch (e) { next(e); }
  }

  async getAll(req, res, next) {
    try {
      const list = await this.prayerService.getAll(req.user);
      res.json({ success: true, data: list.map(pr => this.format(pr, req.user)) });
    } catch (e) { next(e); }
  }

  async markAnswered(req, res, next) {
    try {
      const pr = await this.prayerService.markAnswered(req.params.id, req.user);
      res.json({ success: true, message: tr('Marcado como respondido'), data: this.format(pr, req.user) });
    } catch (e) { next(e); }
  }

  async remove(req, res, next) {
    try {
      await this.prayerService.delete(req.params.id, req.user);
      res.json({ success: true, message: tr('Pedido excluído') });
    } catch (e) { next(e); }
  }

  async pray(req, res, next) {
    try {
      const pr = await this.prayerService.pray(req.params.id, req.user);
      res.json({ success: true, message: tr('Você está orando por este pedido'), data: this.format(pr, req.user) });
    } catch (e) { next(e); }
  }

  async unpray(req, res, next) {
    try {
      const pr = await this.prayerService.unpray(req.params.id, req.user);
      res.json({ success: true, message: tr('Oração removida'), data: this.format(pr, req.user) });
    } catch (e) { next(e); }
  }
}

module.exports = PrayerController;
