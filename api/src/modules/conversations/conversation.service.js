const { getPrismaClient } = require('../../config/database');
const { NotFoundError, ValidationError, ForbiddenError } = require('../../shared/errors/AppError');
const { requireChurch, canManageChurch } = require('../../shared/utils/church.util');
const { isMinor } = require('../../shared/utils/minor.util');
const { notifyUser } = require('../../shared/utils/notifier');
const push = require('../push/push.service');
const { getChapter } = require('../bible/bible-text');
const { BOOKS } = require('../bible/books');
const points = require('../points/points.service');
const { nudgeText } = require('../flame/nudge-text');
const { perLang, tr, trKey, inLang, currentLang } = require('../../shared/i18n');

const MAX_LENGTH = 2000;
const PARTICIPANT_USER = { id: true, name: true, profileImage: true, role: true, birthDate: true, age: true, status: true };
const SENDER = { id: true, name: true, profileImage: true };
const PROTECTED_MESSAGE = trKey('Esta conversa envolve um menor de idade: as mensagens não podem ser apagadas.');

// O versículo no idioma do pedido, ou null se não existir nessa tradução
const verseOf = ({ book, chapter, verse }) => {
  const found = getChapter(book, chapter);
  const v = found?.verses.find((x) => x.verse === Number(verse));
  return v ? { verseRef: `${found.book.name} ${found.chapter}:${v.verse}`, verseText: v.text } : null;
};

// O versículo da palavra profética fica gravado em português: quem usa inglês lê-o na Bíblia em inglês
const shownVerse = (verseRef, verseText) => {
  const [, name, chapter, verse] = (currentLang() === 'en' && /^(.+) (\d+):(\d+)$/.exec(verseRef || '')) || [];
  const book = name && BOOKS.find((b) => b.name === name);
  return (book && verseOf({ book: book.id, chapter, verse })) || { verseRef: verseRef || null, verseText: verseText || null };
};

class ConversationService {
  get prisma() {
    return getPrismaClient();
  }

  // Conversa com um menor de idade: as mensagens ficam sempre guardadas
  isProtected(participants) {
    return participants.some((p) => isMinor(p.user));
  }

  format(conversation, userId) {
    const other = conversation.participants.find((p) => p.userId !== userId)?.user;
    const last = conversation.messages?.[0];
    return {
      id: conversation.id,
      with: other
        ? { id: other.id, name: other.name, profileImage: other.profileImage, role: other.role, isMinor: isMinor(other), status: other.status }
        : null,
      lastMessage: last
        ? { content: nudgeText(last), createdAt: last.createdAt, fromMe: last.senderId === userId, kind: last.kind || null }
        : null,
      lastMessageAt: conversation.lastMessageAt,
      protected: this.isProtected(conversation.participants),
    };
  }

  formatMessage(message, userId) {
    return {
      id: message.id,
      content: nudgeText(message),
      createdAt: message.createdAt,
      sender: message.sender,
      fromMe: message.senderId === userId,
      kind: message.kind || null,
      ...shownVerse(message.verseRef, message.verseText),
    };
  }

  unreadWhere(conversationId, userId, lastReadAt) {
    return {
      conversationId,
      senderId: { not: userId },
      deletedAt: null,
      ...(lastReadAt && { createdAt: { gt: lastReadAt } }),
    };
  }

  // Os líderes leem as conversas privadas da sua comunidade (os membros são avisados na página Mensagens)
  async assertChurchLeader(user, churchId) {
    const church = await this.prisma.church.findUnique({ where: { id: churchId } });
    if (!church || !canManageChurch(user, church)) throw new ForbiddenError(tr('Apenas os líderes desta comunidade veem as conversas privadas'));
  }

  async listForChurch(user, churchId) {
    await this.assertChurchLeader(user, churchId);
    const conversations = await this.prisma.conversation.findMany({
      where: { churchId, messages: { some: { deletedAt: null } } },
      include: { ...this.includeSummary(), _count: { select: { messages: { where: { deletedAt: null } } } } },
      orderBy: { lastMessageAt: 'desc' },
    });
    return conversations.map((c) => ({
      id: c.id,
      participants: c.participants.map((p) => ({ id: p.user.id, name: p.user.name, profileImage: p.user.profileImage, isMinor: isMinor(p.user) })),
      lastMessage: c.messages[0] ? { content: nudgeText(c.messages[0]), createdAt: c.messages[0].createdAt } : null,
      messageCount: c._count.messages,
      protected: this.isProtected(c.participants),
    }));
  }

  async readForChurch(user, churchId, conversationId) {
    await this.assertChurchLeader(user, churchId);
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, churchId },
      include: { participants: { include: { user: { select: PARTICIPANT_USER } } } },
    });
    if (!conversation) throw new NotFoundError(tr('Conversa não encontrada'));
    const messages = await this.prisma.directMessage.findMany({
      where: { conversationId, deletedAt: null },
      include: { sender: { select: SENDER } },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
    return {
      id: conversation.id,
      participants: conversation.participants.map((p) => ({ id: p.user.id, name: p.user.name, isMinor: isMinor(p.user) })),
      protected: this.isProtected(conversation.participants),
      messages: messages.map((m) => ({ id: m.id, content: nudgeText(m), createdAt: m.createdAt, sender: m.sender })),
    };
  }

  includeSummary() {
    return {
      participants: { include: { user: { select: PARTICIPANT_USER } } },
      messages: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' }, take: 1 },
    };
  }

  async list(user) {
    if (!user.churchId) return [];

    const conversations = await this.prisma.conversation.findMany({
      where: { churchId: user.churchId, participants: { some: { userId: user.id } } },
      include: this.includeSummary(),
      orderBy: { lastMessageAt: 'desc' },
      take: 100,
    });

    const unread = await Promise.all(
      conversations.map((c) => {
        const me = c.participants.find((p) => p.userId === user.id);
        return this.prisma.directMessage.count({ where: this.unreadWhere(c.id, user.id, me?.lastReadAt) });
      })
    );

    return conversations.map((c, i) => ({ ...this.format(c, user.id), unread: unread[i] }));
  }

  async unreadTotal(user) {
    if (!user.churchId) return 0;
    const memberships = await this.prisma.conversationParticipant.findMany({
      where: { userId: user.id, conversation: { churchId: user.churchId } },
      select: { conversationId: true, lastReadAt: true },
    });
    const counts = await Promise.all(
      memberships.map((m) => this.prisma.directMessage.count({ where: this.unreadWhere(m.conversationId, user.id, m.lastReadAt) }))
    );
    return counts.reduce((sum, n) => sum + n, 0);
  }

  async assertNotBlocked(userId, otherId) {
    const block = await this.prisma.blockedUser.findFirst({
      where: { OR: [{ blockerId: userId, blockedId: otherId }, { blockerId: otherId, blockedId: userId }] },
    });
    if (block) throw new ForbiddenError(tr('Não é possível conversar com este membro'));
  }

  // Abre a conversa privada com outro membro da mesma comunidade (ou cria-a)
  async start(user, otherUserId) {
    const churchId = requireChurch(user);

    if (!otherUserId || otherUserId === user.id) {
      throw new ValidationError(tr('Escolha outro membro para conversar'));
    }

    const other = await this.prisma.user.findUnique({
      where: { id: otherUserId },
      select: { ...PARTICIPANT_USER, churchId: true },
    });
    if (!other || other.churchId !== churchId) throw new NotFoundError(tr('Membro não encontrado'));
    if (other.status !== 'active') throw new ValidationError(tr('Este membro não pode receber mensagens agora'));
    await this.assertNotBlocked(user.id, other.id);

    const existing = await this.prisma.conversation.findFirst({
      where: {
        churchId,
        AND: [{ participants: { some: { userId: user.id } } }, { participants: { some: { userId: other.id } } }],
      },
      include: this.includeSummary(),
    });
    if (existing) return { ...this.format(existing, user.id), unread: 0 };

    const created = await this.prisma.conversation.create({
      data: {
        churchId,
        participants: { create: [{ userId: user.id, lastReadAt: new Date() }, { userId: other.id }] },
      },
      include: this.includeSummary(),
    });
    return { ...this.format(created, user.id), unread: 0 };
  }

  async findForParticipant(user, conversationId) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, participants: { some: { userId: user.id } } },
      include: { participants: { include: { user: { select: PARTICIPANT_USER } } } },
    });
    if (!conversation) throw new NotFoundError(tr('Conversa não encontrada'));
    return conversation;
  }

  // Últimas mensagens (ou só as posteriores a "after", para atualizar a conversa aberta)
  async messages(user, conversationId, { after } = {}) {
    const conversation = await this.findForParticipant(user, conversationId);
    const afterDate = after ? new Date(after) : null;

    const messages = await this.prisma.directMessage.findMany({
      where: {
        conversationId,
        deletedAt: null,
        ...(afterDate && !Number.isNaN(afterDate.getTime()) && { createdAt: { gt: afterDate } }),
      },
      include: { sender: { select: SENDER } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return {
      conversation: this.format(conversation, user.id),
      messages: messages.reverse().map((m) => this.formatMessage(m, user.id)),
    };
  }

  async send(user, conversationId, content, extra = {}, { push: toPhone = true } = {}) {
    const conversation = await this.findForParticipant(user, conversationId);
    const text = typeof content === 'string' ? content.trim() : '';

    if (!text) throw new ValidationError(tr('Escreva uma mensagem'));
    if (text.length > MAX_LENGTH) throw new ValidationError(tr('A mensagem pode ter no máximo {0} caracteres', MAX_LENGTH));

    const other = conversation.participants.find((p) => p.userId !== user.id)?.user;
    if (!other || other.status === 'blocked') throw new ValidationError(tr('Este membro não pode receber mensagens'));
    await this.assertNotBlocked(user.id, other.id);

    const now = new Date();
    const [message] = await this.prisma.$transaction([
      this.prisma.directMessage.create({
        data: { conversationId, senderId: user.id, content: text, ...extra },
        include: { sender: { select: SENDER } },
      }),
      this.prisma.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: now } }),
      this.prisma.conversationParticipant.update({
        where: { conversationId_userId: { conversationId, userId: user.id } },
        data: { lastReadAt: now },
      }),
    ]);

    // Celular de quem recebe: só o nome (o texto não aparece na tela bloqueada)
    if (toPhone) {
      const others = conversation.participants.map((p) => p.userId).filter((id) => id !== user.id);
      push.sendToUsers(others, perLang(() => ({ title: `💬 ${user.name}`, body: tr('Nova mensagem'), url: `/messages?c=${conversationId}`, tag: `conv-${conversationId}` }))).catch(() => {});
    }

    // "Precisa conversar?": a primeira resposta do conselheiro marca o pedido como respondido
    try {
      await this.prisma.counselRequest?.updateMany({ where: { conversationId, counselorId: user.id, answeredAt: null }, data: { answeredAt: now } });
    } catch (error) {
      console.error('Não foi possível marcar o pedido de conversa como respondido:', error.message);
    }

    return this.formatMessage(message, user.id);
  }

  // Palavra profética: vai direto para o PV da pessoa (mesmas regras do PV: mesma comunidade, bloqueios,
  // conversas com menores guardadas e visíveis para a liderança), com versículo opcional e um aviso
  async sendProphetic(user, toUserId, { content, verse } = {}) {
    const text = typeof content === 'string' ? content.trim() : '';
    if (text.length < 3) throw new ValidationError(tr('Escreva a palavra'));
    if (text.length > 1000) throw new ValidationError(tr('A palavra pode ter no máximo 1000 caracteres'));
    let verseRef = null;
    let verseText = null;
    if (verse && verse.book) {
      const chosen = verseOf(verse);
      if (!chosen) throw new ValidationError(tr('Versículo não encontrado'));
      ({ verseRef, verseText } = inLang('pt', () => verseOf(verse)) || chosen);
    }
    const conversation = await this.start(user, toUserId);
    // Sem o aviso genérico de "nova mensagem": o aviso da palavra profética vai para o celular
    const message = await this.send(user, conversation.id, text, { kind: 'profetica', verseRef, verseText }, { push: false });
    await notifyUser(toUserId, perLang(() => ({
      type: 'prophetic',
      title: tr('✨ {0} enviou uma palavra profética para você', user.name),
      body: shownVerse(verseRef).verseRef || tr('Toque para ler no seu PV.'),
      linkId: conversation.id,
      linkType: 'conversation',
      push: true,
    })));
    await points.award({ userId: user.id, action: 'palavra', refId: message.id });
    return { conversationId: conversation.id, message };
  }

  // Apagar só é possível nas conversas entre adultos (a mensagem fica oculta para os dois)
  async deleteMessage(user, conversationId, messageId) {
    const conversation = await this.findForParticipant(user, conversationId);
    if (this.isProtected(conversation.participants)) throw new ForbiddenError(PROTECTED_MESSAGE);

    const message = await this.prisma.directMessage.findFirst({ where: { id: messageId, conversationId, deletedAt: null } });
    if (!message) throw new NotFoundError(tr('Mensagem não encontrada'));
    if (message.senderId !== user.id) throw new ForbiddenError(tr('Você só pode apagar as suas mensagens'));

    await this.prisma.directMessage.update({ where: { id: messageId }, data: { deletedAt: new Date() } });
    return { id: messageId };
  }

  async markRead(user, conversationId) {
    await this.findForParticipant(user, conversationId);
    await this.prisma.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId: user.id } },
      data: { lastReadAt: new Date() },
    });
    return { id: conversationId };
  }
}

ConversationService.PROTECTED_MESSAGE = PROTECTED_MESSAGE;

module.exports = new ConversationService();
