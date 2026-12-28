// Vértice (conselho jovem): ideias que todos os jovens votam e o post especial no topo do feed.
// Quem posta: quem tem o cargo Vértice aprovado (e a liderança). Quem vota: todos os jovens da comunidade.
// O voto é secreto (só aparecem os totais e o seu próprio voto). A liderança responde a cada ideia.
const { getPrismaClient } = require('../../config/database');
const { ValidationError, NotFoundError, ForbiddenError } = require('../../shared/errors/AppError');
const { requireChurch, canManageChurch, hasCargo } = require('../../shared/utils/church.util');
const { notifyChurch, preview } = require('../../shared/utils/notifier');
const points = require('../points/points.service');
const { locale, perLang, tr } = require('../../shared/i18n');

const DAY = 24 * 60 * 60 * 1000;
const VOTING_DAYS = 7;
const HIGHLIGHT_DAYS = 3;
const MAX_OPEN_IDEAS = 3;
// Cores do post especial (fundo do cartão no topo do feed)
const COLORS = ['vinho', 'azul', 'verde', 'roxo', 'laranja', 'grafite'];

const prisma = () => getPrismaClient();

const text = (value, { min = 0, max, label }) => {
  const clean = typeof value === 'string' ? value.trim().replace(/\s+\n/g, '\n') : '';
  if (clean.length < min) throw new ValidationError(min > 1 ? tr('{0}: escreva pelo menos {1} letras', label, min) : tr('Escreva {0}', label.toLowerCase()));
  if (clean.length > max) throw new ValidationError(tr('{0}: no máximo {1} letras', label, max));
  return clean || null;
};

const churchOf = async (user) => {
  const church = await prisma().church.findUnique({ where: { id: requireChurch(user) }, select: { id: true, name: true, leaderID: true } });
  if (!church) throw new NotFoundError(tr('Comunidade não encontrada'));
  return church;
};

const verticeChurch = async (user) => {
  const church = await churchOf(user);
  if (!hasCargo(user, church, 'vertice')) throw new ForbiddenError(tr('Só o Vértice e a liderança publicam aqui'));
  return church;
};

const isOpen = (idea, now = Date.now()) => idea.status === 'open' && new Date(idea.votingEndsAt).getTime() > now;

const IDEA_INCLUDE = {
  createdBy: { select: { id: true, name: true, profileImage: true } },
  votes: { select: { userId: true, value: true } },
};

// Voto secreto: os totais e o voto de quem está a ver
const formatIdea = (idea, userId, now = Date.now()) => {
  const yes = idea.votes.filter((v) => v.value).length;
  const mine = idea.votes.find((v) => v.userId === userId);
  return {
    id: idea.id,
    title: idea.title,
    description: idea.description,
    author: idea.createdBy,
    createdAt: idea.createdAt,
    votingEndsAt: idea.votingEndsAt,
    status: idea.status,
    voting: isOpen(idea, now),
    decisionNote: idea.decisionNote,
    decidedAt: idea.decidedAt,
    yes,
    no: idea.votes.length - yes,
    myVote: mine ? mine.value : null,
  };
};

/** Ideias da comunidade: em votação primeiro, depois as respondidas e as que esperam resposta. */
const listIdeas = async (user, now = Date.now()) => {
  const church = await churchOf(user);
  const rows = await prisma().idea.findMany({
    where: { churchId: church.id },
    include: IDEA_INCLUDE,
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  const list = rows.map((r) => formatIdea(r, user.id, now));
  const rank = (i) => (i.voting ? 0 : i.status === 'open' ? 1 : 2);
  return list.sort((a, b) => rank(a) - rank(b));
};

const createIdea = async (user, body = {}, now = Date.now()) => {
  const church = await verticeChurch(user);
  const title = text(body.title, { min: 5, max: 100, label: tr('A ideia') });
  const description = text(body.description, { max: 1000, label: tr('A explicação') });
  const open = await prisma().idea.count({ where: { churchId: church.id, createdById: user.id, status: 'open', votingEndsAt: { gt: new Date(now) } } });
  if (open >= MAX_OPEN_IDEAS) throw new ValidationError(tr('Você já tem {0} ideias em votação. Espere uma terminar.', MAX_OPEN_IDEAS));

  const idea = await prisma().idea.create({
    data: { title, description, votingEndsAt: new Date(now + VOTING_DAYS * DAY), createdById: user.id, churchId: church.id },
    include: IDEA_INCLUDE,
  });
  await notifyChurch(church.id, user.id, perLang(() => ({
    type: 'idea', title: tr('Ideia do Vértice: {0}', title), body: tr('Vote Sim ou Não. A votação fica aberta 7 dias.'), linkId: idea.id, linkType: 'idea',
  })));
  return formatIdea(idea, user.id, now);
};

const findIdea = async (user, id) => {
  const church = await churchOf(user);
  const idea = await prisma().idea.findFirst({ where: { id: String(id || ''), churchId: church.id }, include: IDEA_INCLUDE });
  if (!idea) throw new NotFoundError(tr('Ideia não encontrada'));
  return { church, idea };
};

/** Sim (true) ou Não (false); pode mudar o voto enquanto a votação estiver aberta. */
const vote = async (user, id, value, now = Date.now()) => {
  if (typeof value !== 'boolean') throw new ValidationError(tr('Vote Sim ou Não'));
  const { idea } = await findIdea(user, id);
  if (!isOpen(idea, now)) throw new ValidationError(tr('A votação desta ideia já terminou'));
  await prisma().ideaVote.upsert({
    where: { ideaId_userId: { ideaId: idea.id, userId: user.id } },
    update: { value },
    create: { ideaId: idea.id, userId: user.id, value },
  });
  await points.award({ userId: user.id, action: 'voto', refId: `idea:${idea.id}` });
  const updated = await prisma().idea.findUnique({ where: { id: idea.id }, include: IDEA_INCLUDE });
  return formatIdea(updated, user.id, now);
};

/** A liderança responde: "Vai acontecer" (yes) ou "Agora não" (no), com uma frase para todos. */
const decide = async (user, id, body = {}, now = Date.now()) => {
  const { church, idea } = await findIdea(user, id);
  if (!canManageChurch(user, church)) throw new ForbiddenError(tr('Só a liderança responde às ideias'));
  if (!['yes', 'no'].includes(body.status)) throw new ValidationError(tr('Escolha "Vai acontecer" ou "Agora não"'));
  const note = text(body.note, { max: 300, label: tr('A resposta') });
  const updated = await prisma().idea.update({
    where: { id: idea.id },
    data: { status: body.status, decisionNote: note, decidedAt: new Date(now) },
    include: IDEA_INCLUDE,
  });
  await notifyChurch(church.id, user.id, perLang(() => ({
    type: 'idea',
    title: body.status === 'yes' ? tr('Vai acontecer: {0}', idea.title) : tr('Ideia do Vértice: {0} (agora não)', idea.title),
    body: note ? preview(note) : tr('Veja a resposta da liderança.'),
    linkId: idea.id,
    linkType: 'idea',
  })));
  return formatIdea(updated, user.id, now);
};

/** Quem escreveu ou a liderança apagam. */
const removeIdea = async (user, id) => {
  const { church, idea } = await findIdea(user, id);
  if (idea.createdById !== user.id && !canManageChurch(user, church)) throw new ForbiddenError(tr('Só quem escreveu ou a liderança apagam'));
  await prisma().idea.delete({ where: { id: idea.id } });
};

/* ─── Post especial ─── */
const formatHighlight = (h) => h && ({ id: h.id, content: h.content, color: h.color, expiresAt: h.expiresAt, createdAt: h.createdAt, author: h.createdBy });

const activeHighlight = async (user, now = Date.now()) => {
  const church = await churchOf(user);
  const h = await prisma().verticeHighlight.findFirst({
    where: { churchId: church.id, expiresAt: { gt: new Date(now) } },
    include: { createdBy: { select: { id: true, name: true, profileImage: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return formatHighlight(h) || null;
};

const createHighlight = async (user, body = {}, now = Date.now()) => {
  const church = await verticeChurch(user);
  const content = text(body.content, { min: 3, max: 400, label: tr('O texto') });
  const color = COLORS.includes(body.color) ? body.color : COLORS[0];
  const current = await prisma().verticeHighlight.findFirst({ where: { churchId: church.id, expiresAt: { gt: new Date(now) } }, select: { expiresAt: true } });
  if (current) {
    const until = new Date(current.expiresAt).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', timeZone: 'America/New_York' });
    throw new ValidationError(tr('Já há um post especial no ar até {0}. Só um de cada vez.', until));
  }
  const h = await prisma().verticeHighlight.create({
    data: { content, color, expiresAt: new Date(now + HIGHLIGHT_DAYS * DAY), createdById: user.id, churchId: church.id },
    include: { createdBy: { select: { id: true, name: true, profileImage: true } } },
  });
  return formatHighlight(h);
};

/** Tira o post especial do topo (quem escreveu ou a liderança). */
const endHighlight = async (user, id, now = Date.now()) => {
  const church = await churchOf(user);
  const h = await prisma().verticeHighlight.findFirst({ where: { id: String(id || ''), churchId: church.id } });
  if (!h) throw new NotFoundError(tr('Post especial não encontrado'));
  if (h.createdById !== user.id && !canManageChurch(user, church)) throw new ForbiddenError(tr('Só quem escreveu ou a liderança tiram o post'));
  await prisma().verticeHighlight.update({ where: { id: h.id }, data: { expiresAt: new Date(now) } });
};

module.exports = {
  COLORS, VOTING_DAYS, HIGHLIGHT_DAYS, MAX_OPEN_IDEAS,
  listIdeas, createIdea, vote, decide, removeIdea, activeHighlight, createHighlight, endHighlight,
};
