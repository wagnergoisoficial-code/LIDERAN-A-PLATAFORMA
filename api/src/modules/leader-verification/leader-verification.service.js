const { getPrismaClient } = require('../../config/database');
const { ValidationError, NotFoundError, ConflictError, ForbiddenError } = require('../../shared/errors/AppError');
const { notifyUsers, notifyUser } = require('../../shared/utils/notifier');
const { perLang, tr, trData, trKey } = require('../../shared/i18n');

// Campos obrigatórios do pedido e como pedi-los ao líder
const FIELDS = {
  churchName: trKey('a igreja onde é líder'),
  position: trKey('o seu cargo na igreja'),
  city: trKey('a cidade'),
  region: trKey('a província ou o estado'),
  country: trKey('o país'),
  phone: trKey('um telefone de contacto'),
};
// Textos prontos do administrador (os mesmos do site) e o automático: ficam gravados em português e cada um
// lê no seu idioma. O que o administrador escreveu volta como está.
const READY_NOTES = [
  trKey('Dados e documentos confirmados. Bem-vindo à Fourux! Você já pode criar a sua comunidade.'),
  trKey('Tudo certo com o seu cadastro. Que Deus abençoe o seu ministério com os jovens!'),
  trKey('Verificação concluída. Crie a comunidade e convide os jovens com o link de convite.'),
  trKey('O documento de identificação está ilegível. Envie uma foto nítida, com todos os dados visíveis.'),
  trKey('Falta o comprovante de liderança: envie uma carta ou credencial da igreja, assinada pelo pastor.'),
  trKey('Os dados da igreja não conferem com os documentos. Confira o nome e a cidade da igreja e envie de novo.'),
  trKey('O documento enviado está fora da validade. Envie um documento válido.'),
  trKey('Não conseguimos confirmar o telefone informado. Atualize o contato e envie o pedido de novo.'),
  trKey('A conta passou a jovem da comunidade'),
];
const shownNote = (note) => (READY_NOTES.includes(note) ? trData(note) : note);
const shown = (v) => (v ? { ...v, reason: shownNote(v.reason) } : v);
const STATUSES = ['pending', 'approved', 'rejected'];
const DOCUMENT_SELECT = { id: true, kind: true, mimeType: true, size: true, createdAt: true };
const clean = (value, max = 200) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// Verificação de líderes: o líder envia os dados da igreja e documentos; o administrador decide
class LeaderVerificationService {
  get prisma() {
    return getPrismaClient();
  }

  async mine(user) {
    const verification = await this.prisma.leaderVerification.findUnique({
      where: { userId: user.id },
      include: { documents: { select: DOCUMENT_SELECT } },
    });
    return { verified: user.role === 'admin' || !!user.leaderVerifiedAt, verification: shown(verification) };
  }

  async submit(user, body, documents) {
    if (user.role !== 'leader') throw new ForbiddenError(tr('Só contas de líder pedem verificação'));
    if (user.leaderVerifiedAt) throw new ConflictError(tr('A sua conta de líder já está verificada'));

    const data = {};
    for (const [key, label] of Object.entries(FIELDS)) {
      data[key] = clean(body[key]);
      if (data[key].length < 2) throw new ValidationError(tr('Indique {0}', trData(label)));
    }
    data.address = clean(body.address) || null;

    const kinds = new Set(documents.map((d) => d.kind));
    if (!kinds.has('identity')) throw new ValidationError(tr('Anexe um documento de identificação'));
    if (!kinds.has('leadership')) throw new ValidationError(tr('Anexe um documento que comprove a liderança (carta ou credencial da igreja)'));

    const existing = await this.prisma.leaderVerification.findUnique({ where: { userId: user.id } });
    if (existing?.status === 'pending') throw new ConflictError(tr('O seu pedido de verificação já está em análise'));

    // Um pedido recusado é substituído pelo novo (os documentos antigos saem em cascata)
    const verification = await this.prisma.$transaction(async (tx) => {
      if (existing) await tx.leaderVerification.delete({ where: { id: existing.id } });
      return tx.leaderVerification.create({
        data: {
          ...data,
          userId: user.id,
          documents: { create: documents.map((d) => ({ kind: d.kind, mimeType: d.mimeType, size: d.data.length, data: d.data })) },
        },
        include: { documents: { select: DOCUMENT_SELECT } },
      });
    });

    const admins = await this.prisma.user.findMany({ where: { role: 'admin' }, select: { id: true } });
    await notifyUsers(admins.map((a) => a.id), perLang(() => ({
      type: 'leader_verification',
      title: tr('Novo pedido de verificação de líder'),
      body: `${user.name} · ${data.churchName}`,
      linkId: verification.id,
      linkType: 'verification',
    })));
    return verification;
  }

  // Só o próprio líder e os administradores abrem os documentos
  async document(user, documentId) {
    const document = await this.prisma.leaderDocument.findUnique({
      where: { id: documentId },
      include: { verification: { select: { userId: true } } },
    });
    if (!document || (user.role !== 'admin' && document.verification.userId !== user.id)) {
      throw new NotFoundError(tr('Documento não encontrado'));
    }
    return document;
  }

  async list(status) {
    const rows = await this.prisma.leaderVerification.findMany({
      where: STATUSES.includes(status) ? { status } : {},
      include: {
        user: { select: { id: true, name: true, email: true, createdAt: true } },
        documents: { select: DOCUMENT_SELECT },
      },
      orderBy: { submittedAt: 'asc' },
    });
    return rows.map(shown);
  }

  async review(admin, id, { status, reason }) {
    if (!['approved', 'rejected'].includes(status)) throw new ValidationError(tr('Decisão inválida'));
    const note = clean(reason, 500) || null;
    if (status === 'rejected' && !note) throw new ValidationError(tr('Indique o motivo da recusa'));

    const verification = await this.prisma.leaderVerification.findUnique({ where: { id } });
    if (!verification) throw new NotFoundError(tr('Pedido de verificação não encontrado'));

    const now = new Date();
    const [updated] = await this.prisma.$transaction([
      this.prisma.leaderVerification.update({
        where: { id },
        data: { status, reason: status === 'rejected' ? note : null, reviewedAt: now, reviewedById: admin.id },
        include: { user: { select: { id: true, name: true, email: true, createdAt: true } }, documents: { select: DOCUMENT_SELECT } },
      }),
      this.prisma.user.update({ where: { id: verification.userId }, data: { leaderVerifiedAt: status === 'approved' ? now : null } }),
    ]);

    await notifyUser(verification.userId, perLang(() => (status === 'approved'
      ? { type: 'verification_approved', title: tr('Conta de líder verificada'), body: shownNote(note) || tr('Já pode criar a sua comunidade.'), linkId: id, linkType: 'verification' }
      : { type: 'verification_rejected', title: tr('Verificação recusada'), body: shownNote(note), linkId: id, linkType: 'verification' })));

    const admins = await this.prisma.user.findMany({ where: { role: 'admin' }, select: { id: true } });
    await notifyUsers(admins.map((a) => a.id), perLang(() => ({
      type: 'verification_reviewed',
      title: status === 'approved' ? tr('Líder aprovado') : tr('Pedido de líder recusado'),
      body: `${updated.user.name} · ${verification.churchName}`,
      linkId: id,
      linkType: 'verification',
    })));
    return shown(updated);
  }
}

module.exports = new LeaderVerificationService();
