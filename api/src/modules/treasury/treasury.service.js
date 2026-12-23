// Tesouraria: campanhas com meta (termómetro) e "Já doei" (o membro avisa que doou; a tesouraria confirma).
// Uma doação confirmada vira lançamento de entrada e, se for de uma campanha, sobe o termómetro.
const { getPrismaClient } = require('../../config/database');
const { panelWhere } = require('../../shared/utils/cargo-titles');
const { ValidationError, NotFoundError, ForbiddenError } = require('../../shared/errors/AppError');
const { requireChurch, hasCargo } = require('../../shared/utils/church.util');
const { notifyUser, notifyUsers } = require('../../shared/utils/notifier');

const MAX_CENTS = 1000000000;
const MAX_PENDING_PER_PERSON = 10;
const STATUSES = ['pending', 'confirmed', 'rejected'];

const prisma = () => getPrismaClient();

const text = (value, max, label, required = false) => {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (!clean) {
    if (required) throw new ValidationError(`Informe ${label}`);
    return null;
  }
  if (clean.length > max) throw new ValidationError(`${label[0].toUpperCase()}${label.slice(1)}: no máximo ${max} caracteres`);
  return clean;
};

const centsOf = (value, label = 'o valor') => {
  const cents = Math.round(Number(String(value ?? '').replace(',', '.')) * 100);
  if (!Number.isFinite(cents) || cents <= 0 || cents > MAX_CENTS) throw new ValidationError(`Informe ${label} (maior que zero)`);
  return cents;
};

const dateOf = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new ValidationError('Data inválida');
  return date;
};

const memberChurch = async (user) => {
  const church = await prisma().church.findUnique({ where: { id: requireChurch(user) } });
  if (!church) throw new NotFoundError('Comunidade não encontrada');
  return church;
};

const treasuryChurch = async (user) => {
  const church = await memberChurch(user);
  if (!hasCargo(user, church, 'tesoureiro')) throw new ForbiddenError('Só a tesouraria e a liderança têm acesso');
  return church;
};

const currencyOf = (church) => {
  try {
    return JSON.parse(church.donationConfig || '{}').currency || 'USD';
  } catch {
    return 'USD';
  }
};

const money = (cents, currency) => {
  try {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
};

// Quanto já entrou em cada campanha (só entradas)
const raisedBy = async (campaignIds) => {
  if (!campaignIds.length) return {};
  const rows = await prisma().financeEntry.groupBy({
    by: ['campaignId'],
    where: { campaignId: { in: campaignIds }, kind: 'entrada' },
    _sum: { amountCents: true },
  });
  return Object.fromEntries(rows.map((r) => [r.campaignId, r._sum.amountCents || 0]));
};

const CAMPAIGN_SELECT = { id: true, title: true, description: true, goalCents: true, endsAt: true, closedAt: true, createdAt: true };

const withRaised = async (rows) => {
  const raised = await raisedBy(rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, raisedCents: raised[r.id] || 0 }));
};

/* ─── Campanhas ─── */

/** Campanhas abertas, com o termómetro: para todos os membros (botão Doar e Comunidade). */
const activeCampaigns = async (user) => {
  const church = await memberChurch(user);
  const rows = await prisma().campaign.findMany({
    where: { churchId: church.id, closedAt: null },
    select: CAMPAIGN_SELECT,
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  return { currency: currencyOf(church), campaigns: await withRaised(rows) };
};

/** Todas as campanhas (abertas e fechadas): para a tesouraria. */
const listCampaigns = async (user) => {
  const church = await treasuryChurch(user);
  const rows = await prisma().campaign.findMany({ where: { churchId: church.id }, select: CAMPAIGN_SELECT, orderBy: { createdAt: 'desc' }, take: 200 });
  return { currency: currencyOf(church), campaigns: await withRaised(rows) };
};

const campaignData = (body) => ({
  title: text(body.title, 80, 'o nome da campanha', true),
  description: text(body.description, 500, 'a descrição'),
  goalCents: centsOf(body.goal, 'a meta'),
  endsAt: dateOf(body.endsAt),
});

const createCampaign = async (user, body = {}) => {
  const church = await treasuryChurch(user);
  const open = await prisma().campaign.count({ where: { churchId: church.id, closedAt: null } });
  if (open >= 10) throw new ValidationError('No máximo 10 campanhas abertas ao mesmo tempo');
  const campaign = await prisma().campaign.create({
    data: { ...campaignData(body), createdById: user.id, churchId: church.id },
    select: CAMPAIGN_SELECT,
  });
  return { ...campaign, raisedCents: 0 };
};

// Editar os dados ou fechar/reabrir (closed: true/false)
const updateCampaign = async (user, id, body = {}) => {
  const church = await treasuryChurch(user);
  const found = await prisma().campaign.findFirst({ where: { id, churchId: church.id }, select: { id: true } });
  if (!found) throw new NotFoundError('Campanha não encontrada');
  const data = body.closed === undefined ? campaignData(body) : { closedAt: body.closed ? new Date() : null };
  const campaign = await prisma().campaign.update({ where: { id }, data, select: CAMPAIGN_SELECT });
  return (await withRaised([campaign]))[0];
};

const campaignOf = async (churchId, campaignId, { openOnly = false } = {}) => {
  if (!campaignId) return null;
  const campaign = await prisma().campaign.findFirst({
    where: { id: String(campaignId), churchId, ...(openOnly && { closedAt: null }) },
    select: { id: true, title: true },
  });
  if (!campaign) throw new ValidationError(openOnly ? 'Esta campanha já não está aberta' : 'Campanha não encontrada');
  return campaign;
};

/* ─── "Já doei" ─── */

const CLAIM_SELECT = {
  id: true, amountCents: true, note: true, status: true, reason: true, proofMime: true, createdAt: true, reviewedAt: true,
  campaign: { select: { id: true, title: true } },
};

const formatClaim = (c) => {
  const { proofMime, ...rest } = c;
  return { ...rest, hasProof: !!proofMime };
};

/** O membro avisa que doou. O comprovante (imagem ou PDF) é opcional, mas ajuda a tesouraria. */
const createClaim = async (user, body = {}, proof = null) => {
  const church = await memberChurch(user);
  const amountCents = centsOf(body.amount);
  const campaign = await campaignOf(church.id, body.campaignId, { openOnly: true });
  const pending = await prisma().donationClaim.count({ where: { userId: user.id, status: 'pending' } });
  if (pending >= MAX_PENDING_PER_PERSON) {
    throw new ValidationError('Você já tem doações à espera de confirmação. Aguarde a tesouraria confirmar.');
  }
  const claim = await prisma().donationClaim.create({
    data: {
      amountCents,
      note: text(body.note, 300, 'a mensagem'),
      proofMime: proof?.mimeType || null,
      proofSize: proof ? proof.data.length : null,
      proofData: proof?.data || null,
      userId: user.id,
      churchId: church.id,
      campaignId: campaign?.id || null,
    },
    select: CLAIM_SELECT,
  });

  // Avisa quem confirma: a tesouraria e a liderança da comunidade
  const reviewers = await prisma().user.findMany({
    where: { churchId: church.id, status: 'active', OR: [...panelWhere('tesoureiro'), { role: 'leader' }] },
    select: { id: true },
  });
  await notifyUsers([...reviewers.map((r) => r.id), church.leaderID].filter((id) => id && id !== user.id), {
    type: 'donation',
    title: `${user.name} avisou uma doação de ${money(amountCents, currencyOf(church))}`,
    body: campaign ? `Campanha: ${campaign.title}. Confirme em Tesouraria → Confirmar doações.` : 'Confirme em Tesouraria → Confirmar doações.',
    linkType: 'donations',
  });
  return formatClaim(claim);
};

/** As doações que o próprio membro avisou, com o estado de cada uma. */
const myClaims = async (user) => {
  const church = await memberChurch(user);
  const rows = await prisma().donationClaim.findMany({
    where: { userId: user.id, churchId: church.id },
    select: CLAIM_SELECT,
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  return { currency: currencyOf(church), claims: rows.map(formatClaim) };
};

/** Para a tesouraria: as doações avisadas (por padrão, só as que esperam confirmação). */
const listClaims = async (user, status = 'pending') => {
  const church = await treasuryChurch(user);
  if (status !== 'all' && !STATUSES.includes(status)) throw new ValidationError('Estado inválido');
  const rows = await prisma().donationClaim.findMany({
    where: { churchId: church.id, ...(status !== 'all' && { status }) },
    select: { ...CLAIM_SELECT, user: { select: { id: true, name: true, profileImage: true } } },
    orderBy: { createdAt: status === 'pending' ? 'asc' : 'desc' },
    take: 300,
  });
  return { currency: currencyOf(church), claims: rows.map(formatClaim) };
};

/** O comprovante: só o próprio membro e a tesouraria/liderança da comunidade. */
const claimProof = async (user, id) => {
  const church = await memberChurch(user);
  const claim = await prisma().donationClaim.findFirst({
    where: { id, churchId: church.id },
    select: { userId: true, proofMime: true, proofData: true },
  });
  if (!claim?.proofData) throw new NotFoundError('Comprovante não encontrado');
  if (claim.userId !== user.id && !hasCargo(user, church, 'tesoureiro')) throw new NotFoundError('Comprovante não encontrado');
  return { mimeType: claim.proofMime, data: claim.proofData };
};

const pendingClaim = async (churchId, id) => {
  const claim = await prisma().donationClaim.findFirst({
    where: { id, churchId },
    select: { id: true, status: true, userId: true, amountCents: true, campaignId: true, note: true, user: { select: { name: true } } },
  });
  if (!claim) throw new NotFoundError('Doação não encontrada');
  if (claim.status !== 'pending') throw new ValidationError('Esta doação já foi revista');
  return claim;
};

/**
 * Confirma: cria o lançamento de entrada (com o valor certo, se a tesouraria corrigir) e avisa o membro.
 * Feito numa transação e só se a doação ainda estiver à espera, para nunca contar duas vezes.
 */
const confirmClaim = async (user, id, body = {}) => {
  const church = await treasuryChurch(user);
  const claim = await pendingClaim(church.id, id);
  const amountCents = body.amount !== undefined && body.amount !== '' ? centsOf(body.amount) : claim.amountCents;
  const category = text(body.category, 60, 'a categoria') || (claim.campaignId ? 'Campanha' : 'Oferta');
  const date = dateOf(body.date) || new Date();

  const entry = await prisma().$transaction(async (tx) => {
    const { count } = await tx.donationClaim.updateMany({
      where: { id: claim.id, status: 'pending' },
      data: { status: 'confirmed', reviewedById: user.id, reviewedAt: new Date(), amountCents },
    });
    if (!count) throw new ValidationError('Esta doação já foi revista');
    const created = await tx.financeEntry.create({
      data: {
        kind: 'entrada',
        category,
        amountCents,
        date,
        description: `Doação avisada pelo app${claim.note ? `: ${claim.note}` : ''}`.slice(0, 300),
        memberId: claim.userId,
        campaignId: claim.campaignId,
        createdById: user.id,
        churchId: church.id,
      },
    });
    await tx.donationClaim.update({ where: { id: claim.id }, data: { financeEntryId: created.id } });
    return created;
  });

  await notifyUser(claim.userId, {
    type: 'donation',
    title: `A sua doação de ${money(amountCents, currencyOf(church))} foi confirmada`,
    body: 'Obrigado pela sua oferta!',
  });
  return { id: claim.id, status: 'confirmed', amountCents, financeEntryId: entry.id };
};

/** Não confirma (ex.: o valor não chegou). O membro recebe o motivo. */
const rejectClaim = async (user, id, body = {}) => {
  const church = await treasuryChurch(user);
  const claim = await pendingClaim(church.id, id);
  const reason = text(body.reason, 200, 'o motivo', true);
  const { count } = await prisma().donationClaim.updateMany({
    where: { id: claim.id, status: 'pending' },
    data: { status: 'rejected', reason, reviewedById: user.id, reviewedAt: new Date() },
  });
  if (!count) throw new ValidationError('Esta doação já foi revista');
  await notifyUser(claim.userId, {
    type: 'donation',
    title: `A tesouraria não confirmou a sua doação de ${money(claim.amountCents, currencyOf(church))}`,
    body: reason,
  });
  return { id: claim.id, status: 'rejected', reason };
};

module.exports = {
  activeCampaigns, listCampaigns, createCampaign, updateCampaign, campaignOf,
  createClaim, myClaims, listClaims, claimProof, confirmClaim, rejectClaim,
};
