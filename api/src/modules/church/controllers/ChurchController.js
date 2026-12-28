const ChurchService = require('../services/ChurchService');
const { tr } = require('../../../shared/i18n');

class ChurchController {
  async createChurch(req, res, next) {
    try {
      const { name, title, description, imageUrl, cultosDias } = req.body;
      const { church, session } = await ChurchService.createChurch(
        { name, title, description, imageUrl, cultosDias },
        req.user
      );

      res.status(201).json({
        success: true,
        message: tr('Comunidade criada com sucesso'),
        data: church,
        session,
      });
    } catch (error) {
      next(error);
    }
  }

  async getChurch(req, res, next) {
    try {
      const church = await ChurchService.getChurch(req.params.churchId, req.user);
      res.status(200).json({ success: true, data: church });
    } catch (error) {
      next(error);
    }
  }

  async getChurchesByLeader(req, res, next) {
    try {
      const churches = await ChurchService.getChurchesByLeader(req.user);
      res.status(200).json({ success: true, data: churches });
    } catch (error) {
      next(error);
    }
  }

  async updateChurch(req, res, next) {
    try {
      const { name, title, description, imageUrl, cultosDias } = req.body;
      const church = await ChurchService.updateChurch(
        req.params.churchId,
        { name, title, description, imageUrl, cultosDias },
        req.user
      );

      res.status(200).json({
        success: true,
        message: tr('Comunidade atualizada'),
        data: church,
      });
    } catch (error) {
      next(error);
    }
  }

  async deleteChurch(req, res, next) {
    try {
      const { session } = await ChurchService.deleteChurch(req.params.churchId, req.user);

      res.status(200).json({
        success: true,
        message: tr('Comunidade excluída'),
        session,
      });
    } catch (error) {
      next(error);
    }
  }

  async setMemberRole(req, res, next) {
    try {
      const { churchId, memberId } = req.params;
      const member = await ChurchService.setMemberRole(memberId, churchId, req.body.role, req.user);
      res.status(200).json({
        success: true,
        message: member.role === 'leader' ? tr('{0} agora é líder', member.name) : tr('{0} deixou de ser líder', member.name),
        data: member,
      });
    } catch (error) {
      next(error);
    }
  }

  async getInvite(req, res, next) {
    try {
      const invite = await ChurchService.getInvite(req.params.churchId, req.user, { regenerate: req.method === 'POST' });
      res.status(200).json({
        success: true,
        message: req.method === 'POST' ? tr('Novo link de convite gerado: o anterior deixou de funcionar') : undefined,
        data: invite,
      });
    } catch (error) {
      next(error);
    }
  }

  async activateChurch(req, res, next) {
    try {
      const { church, session } = await ChurchService.activateChurch(req.params.churchId, req.user);

      res.status(200).json({
        success: true,
        message: tr('{0} agora é a sua comunidade ativa', church.name),
        data: church,
        session,
      });
    } catch (error) {
      next(error);
    }
  }

  async getChurchMembers(req, res, next) {
    try {
      const members = await ChurchService.getChurchMembers(req.params.churchId, req.user);
      res.status(200).json({ success: true, data: members });
    } catch (error) {
      next(error);
    }
  }

  async addMemberToChurch(req, res, next) {
    try {
      const member = await ChurchService.addMemberToChurch(req.body.userId, req.params.churchId, req.user);

      res.status(200).json({
        success: true,
        message: tr('Membro adicionado à comunidade'),
        data: member,
      });
    } catch (error) {
      next(error);
    }
  }

  async getMemberStats(req, res, next) {
    try {
      const stats = await ChurchService.getMemberStats(req.params.churchId, req.user);
      res.status(200).json({ success: true, data: stats });
    } catch (error) {
      next(error);
    }
  }

  async removeMemberFromChurch(req, res, next) {
    try {
      const { churchId, memberId } = req.params;
      await ChurchService.removeMemberFromChurch(memberId, churchId, req.user);

      res.status(200).json({
        success: true,
        message: tr('Membro removido da comunidade'),
      });
    } catch (error) {
      next(error);
    }
  }

  async updateMember(req, res, next) {
    try {
      const { churchId, memberId } = req.params;
      const { name, title, location, age, birthDate } = req.body;
      const member = await ChurchService.updateMember(memberId, churchId, { name, title, location, age, birthDate }, req.user);

      res.status(200).json({
        success: true,
        message: tr('Membro atualizado'),
        data: member,
      });
    } catch (error) {
      next(error);
    }
  }

  async moderateMember(req, res, next) {
    try {
      const { churchId, memberId } = req.params;
      const { action, days, reason, reportId } = req.body;
      const member = await ChurchService.moderateMember(memberId, churchId, { action, days, reason, reportId }, req.user);
      res.status(200).json({ success: true, message: tr('Estado do membro atualizado'), data: member });
    } catch (error) {
      next(error);
    }
  }

  async authorizeMinor(req, res, next) {
    try {
      const { churchId, memberId } = req.params;
      const member = await ChurchService.authorizeMinor(memberId, churchId, req.uploadedImageUrl || null, req.user);
      res.status(200).json({ success: true, message: tr('Autorização registrada: a conta do menor está ativa'), data: member });
    } catch (error) {
      next(error);
    }
  }

  async addGuardian(req, res, next) {
    try {
      const { churchId, memberId } = req.params;
      const member = await ChurchService.addGuardian(memberId, churchId, req.body, req.user);
      res.status(201).json({ success: true, message: tr('Responsável vinculado ao membro'), data: member });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new ChurchController();
