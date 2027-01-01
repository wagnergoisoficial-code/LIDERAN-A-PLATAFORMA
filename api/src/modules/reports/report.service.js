const { getPrismaClient } = require('../../config/database');
const { NotFoundError, ValidationError, ForbiddenError } = require('../../shared/errors/AppError');
const { requireChurch, canManageChurch } = require('../../shared/utils/church.util');
const { isMinor } = require('../../shared/utils/minor.util');
const { notifyUsers } = require('../../shared/utils/notifier');
const { perLang, tr, trData, trKey } = require('../../shared/i18n');

const TARGET_TYPES = ['conversation', 'community_chat', 'post', 'prayer_request', 'video', 'profile'];
const STATUSES = ['open', 'resolved', 'dismissed'];
const TYPE_LABELS = {
  conversation: trKey('uma conversa privada'),
  community_chat: trKey('uma mensagem no chat da comunidade'),
  post: trKey('uma publicação'),
  prayer_request: trKey('um pedido de oração'),
  video: trKey('um vídeo'),
  profile: trKey('um perfil'),
};
// Por que a pessoa denunciou (opcional; sem resposta fica 'quick'). A chave vem do site; a frase é traduzida para quem lê.
const REASONS = {
  desconforto: trKey('Me deixou desconfortável'),
  ofensa: trKey('Ofensa ou ameaça'),
  pedido: trKey('Pediu foto, segredo ou encontro'),
  improprio: trKey('Conteúdo impróprio'),
  mentira: trKey('Mentira ou golpe'),
  ajuda: trKey('Essa pessoa precisa de ajuda'),
  outro: trKey('Outro motivo'),
};
const USER_BRIEF = { id: true, name: true, profileImage: true, role: true, birthDate: true, age: true, status: true };
// Denúncias iguais seguidas não se repetem no painel do líder
const DEDUPE_MS = 10 * 60 * 1000;

const person = (u) => (u ? { id: u.id, name: u.name, role: u.role, isMinor: isMinor(u) } : null);

class ReportService {
  get prisma() {
    return getPrismaClient();
  }

  directMessages(conversationId, take = 300) {
    return this.prisma.directMessage
      .findMany({
        where: { conversationId },
        include: { sender: { select: USER_BRIEF } },
        orderBy: { createdAt: 'desc' },
        take,
      })
      .then((list) =>
        list.reverse().map((m) => ({
          id: m.id,
          sender: person(m.sender),
          content: m.content,
          createdAt: m.createdAt,
          deletedAt: m.deletedAt,
        }))
      );
  }

  // Cópia do que foi denunciado, tal como estava no momento da denúncia.
  // viewerIds: quem tem acesso à conversa (o próprio, ou os filhos de um responsável)
  async buildSnapshot(user, churchId, targetType, targetId, viewerIds = [user.id]) {
    const prisma = this.prisma;

    if (targetType === 'conversation') {
      const conversation = await prisma.conversation.findFirst({
        where: { id: targetId, churchId, participants: { some: { userId: { in: viewerIds } } } },
        include: { participants: { include: { user: { select: USER_BRIEF } } } },
      });
      if (!conversation) throw new NotFoundError(tr('Conversa não encontrada'));
      const other = conversation.participants.find((p) => !viewerIds.includes(p.userId))?.user;
      return {
        targetUserId: other?.id || null,
        snapshot: {
          kind: 'conversation',
          participants: conversation.participants.map((p) => person(p.user)),
          messages: await this.directMessages(conversation.id),
        },
      };
    }

    if (targetType === 'community_chat') {
      let reported = null;
      if (targetId && targetId !== churchId) {
        reported = await prisma.message.findFirst({ where: { id: targetId, churchId } });
        if (!reported) throw new NotFoundError(tr('Mensagem não encontrada'));
      }
      const recent = await prisma.message.findMany({
        where: { churchId },
        include: { user: { select: USER_BRIEF } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      return {
        targetUserId: reported?.userId || null,
        snapshot: {
          kind: 'community_chat',
          reportedMessageId: reported?.id || null,
          messages: recent.reverse().map((m) => ({
            id: m.id,
            sender: person(m.user),
            content: m.content,
            createdAt: m.createdAt,
            hiddenAt: m.hiddenAt,
          })),
        },
      };
    }

    if (targetType === 'post') {
      const post = await prisma.post.findFirst({
        where: { id: targetId, OR: [{ churchId }, { type: 'donation' }] },
        include: {
          user: { select: USER_BRIEF },
          comments: { include: { user: { select: USER_BRIEF } }, orderBy: { createdAt: 'asc' } },
        },
      });
      if (!post) throw new NotFoundError(tr('Publicação não encontrada'));
      return {
        churchId: post.churchId,
        targetUserId: post.userId,
        snapshot: {
          kind: 'post',
          post: { id: post.id, type: post.type, author: person(post.user), content: post.content, imageUrl: post.imageUrl, location: post.location, createdAt: post.createdAt },
          comments: post.comments.map((c) => ({ id: c.id, author: person(c.user), content: c.content, createdAt: c.createdAt })),
        },
      };
    }

    // Vídeo aprovado aparece em todas as comunidades: denuncia-se de qualquer uma
    if (targetType === 'video') {
      const video = await prisma.video.findFirst({
        where: { id: targetId, OR: [{ churchId }, { status: 'approved' }] },
        include: { user: { select: USER_BRIEF }, church: { select: { name: true } } },
      });
      if (!video) throw new NotFoundError(tr('Vídeo não encontrado'));
      return {
        churchId: video.churchId,
        targetUserId: video.userId,
        snapshot: {
          kind: 'video',
          video: {
            id: video.id, title: video.title, description: video.description, provider: video.provider,
            sourceId: video.sourceId, author: person(video.user), churchName: video.church?.name, createdAt: video.createdAt,
          },
        },
      };
    }

    if (targetType === 'prayer_request') {
      const request = await prisma.prayerRequest.findFirst({ where: { id: targetId, churchId } });
      if (!request) throw new NotFoundError(tr('Pedido de oração não encontrado'));
      const author = await prisma.user.findUnique({ where: { id: request.userId }, select: USER_BRIEF });
      return {
        targetUserId: request.userId,
        snapshot: {
          kind: 'prayer_request',
          prayer: { id: request.id, author: person(author), title: request.title, content: request.content, createdAt: request.createdAt },
        },
      };
    }

    // Perfil: dados da pessoa, a conversa privada com quem denunciou e a atividade recente
    const target = await prisma.user.findFirst({
      where: { id: targetId, churchId },
      select: { ...USER_BRIEF, title: true, createdAt: true },
    });
    if (!target) throw new NotFoundError(tr('Usuário não encontrado'));
    if (target.id === user.id) throw new ValidationError(tr('Você não pode denunciar o seu próprio perfil'));

    const conversation = await prisma.conversation.findFirst({
      where: {
        churchId,
        AND: [{ participants: { some: { userId: user.id } } }, { participants: { some: { userId: target.id } } }],
      },
    });
    const [posts, chat] = await Promise.all([
      prisma.post.findMany({ where: { userId: target.id, churchId }, orderBy: { createdAt: 'desc' }, take: 10 }),
      prisma.message.findMany({ where: { userId: target.id, churchId }, orderBy: { createdAt: 'desc' }, take: 30 }),
    ]);

    return {
      targetUserId: target.id,
      snapshot: {
        kind: 'profile',
        user: { ...person(target), title: target.title, memberSince: target.createdAt },
        conversation: conversation ? { id: conversation.id, messages: await this.directMessages(conversation.id) } : null,
        recentPosts: posts.map((p) => ({ id: p.id, content: p.content, imageUrl: p.imageUrl, createdAt: p.createdAt })),
        recentChatMessages: chat.map((m) => ({ id: m.id, content: m.content, createdAt: m.createdAt, hiddenAt: m.hiddenAt })),
      },
    };
  }

  // Vai direto para os líderes da comunidade. O site pergunta antes de enviar; o motivo e o texto são opcionais.
  async create(user, { targetType, targetId, details, reason }) {
    if (!TARGET_TYPES.includes(targetType)) throw new ValidationError(tr('Tipo de denúncia inválido'));
    if (!targetId) throw new ValidationError(tr('Indique o que está denunciando'));
    const note = typeof details === 'string' ? details.trim().slice(0, 1000) : null;
    const why = typeof reason === 'string' && Object.hasOwn(REASONS, reason) ? reason : null;

    const { churchId, viewerIds } = user.role === 'guardian'
      ? await this.guardianScope(user, targetType, targetId)
      : { churchId: requireChurch(user), viewerIds: [user.id] };

    const recent = await this.prisma.report.findFirst({
      where: {
        reporterId: user.id,
        targetType,
        targetId,
        status: 'open',
        createdAt: { gt: new Date(Date.now() - DEDUPE_MS) },
      },
    });
    if (recent) {
      if (note || why) {
        await this.prisma.report.update({ where: { id: recent.id }, data: { ...(note && { details: note }), ...(why && { reason: why }) } });
      }
      return { id: recent.id, status: recent.status, duplicate: true };
    }

    const built = await this.buildSnapshot(user, churchId, targetType, targetId, viewerIds);
    const { targetUserId, snapshot } = built;
    // Conteúdo de outra comunidade (doações): a denúncia vai para quem a pode moderar
    const reportChurchId = built.churchId || churchId;

    const report = await this.prisma.report.create({
      data: {
        churchId: reportChurchId,
        reporterId: user.id,
        targetType,
        targetId,
        targetUserId,
        ...(why && { reason: why }),
        details: note || null,
        snapshot: JSON.stringify(snapshot),
      },
    });

    await this.notifyLeaders(reportChurchId, report, user, targetUserId);
    return { id: report.id, status: report.status, duplicate: false };
  }

  // O responsável não pertence a nenhuma comunidade: só denuncia conversas dos filhos,
  // e a denúncia vai para a comunidade onde a conversa aconteceu
  async guardianScope(user, targetType, targetId) {
    if (targetType !== 'conversation') {
      throw new ForbiddenError(tr('Os responsáveis só podem denunciar conversas dos filhos'));
    }
    const links = await this.prisma.guardianship.findMany({ where: { guardianId: user.id }, select: { minorId: true } });
    const viewerIds = links.map((l) => l.minorId);
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: targetId, participants: { some: { userId: { in: viewerIds } } } },
      select: { churchId: true },
    });
    if (!conversation) throw new NotFoundError(tr('Conversa não encontrada'));
    return { churchId: conversation.churchId, viewerIds };
  }

  // Líderes da comunidade; se o denunciado for líder, também os administradores da plataforma
  async notifyLeaders(churchId, report, reporter, targetUserId) {
    const church = await this.prisma.church.findUnique({ where: { id: churchId }, select: { leaderID: true } });
    const leaders = await this.prisma.user.findMany({
      where: { OR: [{ id: church?.leaderID || undefined }, { churchId, role: 'leader' }] },
      select: { id: true },
    });
    let recipients = leaders.map((l) => l.id);

    if (targetUserId && recipients.includes(targetUserId)) {
      const admins = await this.prisma.user.findMany({ where: { role: 'admin' }, select: { id: true } });
      recipients = recipients.filter((id) => id !== targetUserId).concat(admins.map((a) => a.id));
    }

    await notifyUsers(recipients.filter((id) => id !== reporter.id), perLang(() => ({
        type: 'report',
        title: tr('Nova denúncia'),
        body: `${this.reportedText(report, reporter)}${REASONS[report.reason] ? `: “${trData(REASONS[report.reason])}”` : ''}`,
        linkId: report.id,
        linkType: 'report',
      })));
  }

  reportedText(report, reporter) {
    return tr('{0}{1} denunciou {2}', reporter.name, reporter.role === 'guardian' ? tr(' (responsável)') : '', trData(TYPE_LABELS[report.targetType]));
  }

  // Líder denunciado não vê a denúncia nem quem a fez: fica com os outros líderes e os administradores (os mesmos que
  // notifyLeaders avisa). Se não houver mais ninguém, ele continua a vê-la: nenhuma denúncia fica sem dono.
  async hiddenFrom(user, church) {
    const others = await this.prisma.user.count({
      where: {
        id: { not: user.id },
        status: 'active',
        OR: [{ role: 'admin' }, { churchId: church.id, role: 'leader' }, ...(church.leaderID ? [{ id: church.leaderID }] : [])],
      },
    });
    return others > 0;
  }

  // Sem o "null", o banco deixaria de fora as denúncias sem uma pessoa denunciada (o chat da comunidade inteiro)
  async visibleTo(user, church) {
    return (await this.hiddenFrom(user, church)) ? { OR: [{ targetUserId: null }, { targetUserId: { not: user.id } }] } : {};
  }

  async findManageable(user, reportId) {
    const report = await this.prisma.report.findUnique({
      where: { id: reportId },
      include: {
        church: true,
        reporter: { select: USER_BRIEF },
        targetUser: { select: { ...USER_BRIEF, suspendedUntil: true } },
      },
    });
    if (!report) throw new NotFoundError(tr('Denúncia não encontrada'));
    if (!canManageChurch(user, report.church)) throw new NotFoundError(tr('Denúncia não encontrada'));
    if (report.targetUserId === user.id && await this.hiddenFrom(user, report.church)) throw new NotFoundError(tr('Denúncia não encontrada'));
    return report;
  }

  formatSummary(report) {
    return {
      id: report.id,
      targetType: report.targetType,
      targetId: report.targetId,
      status: report.status,
      reason: report.reason,
      details: report.details,
      createdAt: report.createdAt,
      resolvedAt: report.resolvedAt,
      resolution: report.resolution,
      reporter: person(report.reporter),
      targetUser: report.targetUser
        ? { ...person(report.targetUser), status: report.targetUser.status, suspendedUntil: report.targetUser.suspendedUntil }
        : null,
    };
  }

  async list(user, { churchId, status } = {}) {
    const id = churchId || user.churchId;
    if (!id) return [];
    const church = await this.prisma.church.findUnique({ where: { id } });
    if (!church || !canManageChurch(user, church)) throw new ForbiddenError(tr('Apenas os líderes desta comunidade veem as denúncias'));

    const reports = await this.prisma.report.findMany({
      where: { churchId: id, ...(STATUSES.includes(status) && { status }), ...(await this.visibleTo(user, church)) },
      include: {
        reporter: { select: USER_BRIEF },
        targetUser: { select: { ...USER_BRIEF, suspendedUntil: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return reports.map((r) => this.formatSummary(r));
  }

  async get(user, reportId) {
    const report = await this.findManageable(user, reportId);
    return { ...this.formatSummary(report), churchId: report.churchId, snapshot: JSON.parse(report.snapshot) };
  }

  async update(user, reportId, { status, resolution }) {
    if (!STATUSES.includes(status)) throw new ValidationError(tr('Estado inválido'));
    await this.findManageable(user, reportId);
    await this.prisma.report.update({
      where: { id: reportId },
      data: {
        status,
        resolution: typeof resolution === 'string' ? resolution.trim().slice(0, 1000) || null : null,
        resolvedById: status === 'open' ? null : user.id,
        resolvedAt: status === 'open' ? null : new Date(),
      },
    });
    return this.get(user, reportId);
  }

  async countOpen(user, churchId) {
    const id = churchId || user.churchId;
    if (!id) return 0;
    const church = await this.prisma.church.findUnique({ where: { id } });
    if (!church || !canManageChurch(user, church)) return 0;
    return this.prisma.report.count({ where: { churchId: id, status: 'open', ...(await this.visibleTo(user, church)) } });
  }
}

ReportService.TARGET_TYPES = TARGET_TYPES;

module.exports = new ReportService();
