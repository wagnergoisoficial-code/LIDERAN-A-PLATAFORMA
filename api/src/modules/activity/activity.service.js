const { getPrismaClient } = require('../../config/database');
const { ForbiddenError, ValidationError } = require('../../shared/errors/AppError');
const { canManageChurch, requireChurch } = require('../../shared/utils/church.util');
const points = require('../points/points.service');
const { tr } = require('../../shared/i18n');

// Medição de uso: quando cada pessoa usou a Fourux pela última vez e o que já viu no feed.
const prisma = () => getPrismaClient();

const DAY_MS = 24 * 60 * 60 * 1000;
const TOUCH_EVERY_MS = 5 * 60 * 1000;      // a última atividade é gravada no máximo a cada 5 minutos
// devotional_open: abriu o devocional (não só passou por ele) — faz sumir o cartão do "Meu dia"
const VIEW_KINDS = ['post', 'prayer', 'video', 'poll', 'event', 'devotional', 'devotional_open'];
const MAX_BATCH = 60;                      // itens por envio
const KEEP_VIEWS_DAYS = 90;                // visualizações mais antigas são apagadas
const MY_VIEWS_DAYS = 30;                  // o feed só precisa saber o que a pessoa viu no último mês
const MY_VIEWS_LIMIT = 5000;
const YOUTH_ROLES = ['member', 'leader'];

/** Chamado a cada pedido com login: grava a última atividade se a anterior tem mais de 5 minutos. Nunca falha o pedido. */
const touch = (user, now = new Date()) => {
  if (!user?.id) return;
  const last = user.lastActiveAt ? new Date(user.lastActiveAt).getTime() : 0;
  if (now.getTime() - last < TOUCH_EVERY_MS) return;
  try {
    const done = prisma().user.updateMany({ where: { id: user.id }, data: { lastActiveAt: now } });
    if (done && typeof done.catch === 'function') done.catch(() => {});
  } catch { /* medir nunca atrapalha quem está usando */ }
};

let lastCleanup = 0;
const cleanup = (now) => {
  if (now.getTime() - lastCleanup < DAY_MS) return;
  lastCleanup = now.getTime();
  prisma().feedView.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - KEEP_VIEWS_DAYS * DAY_MS) } } }).catch(() => {});
};

const parseItems = (items) => {
  if (!Array.isArray(items)) throw new ValidationError(tr('Lista de itens inválida'));
  const seen = new Set();
  const out = [];
  for (const it of items.slice(0, MAX_BATCH)) {
    const kind = typeof it?.kind === 'string' ? it.kind : '';
    const itemId = typeof it?.id === 'string' ? it.id.trim() : '';
    if (!VIEW_KINDS.includes(kind) || !itemId || itemId.length > 64) continue;
    const key = `${kind}:${itemId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind, itemId });
  }
  return out;
};

/** O feed avisa o que apareceu na tela: grava a primeira vez de cada item (repetidos são ignorados). */
const recordViews = async (user, items, now = new Date()) => {
  const list = parseItems(items);
  if (!list.length) return { recorded: 0 };
  const existing = await prisma().feedView.findMany({
    where: { userId: user.id, OR: list.map(({ kind, itemId }) => ({ kind, itemId })) },
    select: { kind: true, itemId: true },
  });
  const have = new Set(existing.map((v) => `${v.kind}:${v.itemId}`));
  const fresh = list.filter((v) => !have.has(`${v.kind}:${v.itemId}`));
  let recorded = 0;
  for (const v of fresh) {
    try {
      await prisma().feedView.create({ data: { userId: user.id, kind: v.kind, itemId: v.itemId, createdAt: now } });
      recorded += 1;
    } catch (error) {
      if (error?.code !== 'P2002') throw error; // outro aparelho gravou ao mesmo tempo: tudo bem
    }
  }
  cleanup(now);
  return { recorded };
};

/** O que a pessoa já viu no último mês ("post:id", "prayer:id"...), para o feed descer esses itens. */
const myViews = async (user, now = new Date()) => {
  const rows = await prisma().feedView.findMany({
    where: { userId: user.id, createdAt: { gte: new Date(now.getTime() - MY_VIEWS_DAYS * DAY_MS) } },
    select: { kind: true, itemId: true },
    orderBy: { createdAt: 'desc' },
    take: MY_VIEWS_LIMIT,
  });
  return rows.map((v) => `${v.kind}:${v.itemId}`);
};

// Dias de calendário (horário da igreja) entre duas datas
const dayNumber = (day) => Math.round(Date.parse(`${day}T12:00:00Z`) / DAY_MS);
const daysBetween = (from, to) => dayNumber(points.dayOf(to)) - dayNumber(points.dayOf(from));

/** Liderança: quem entrou hoje e na semana, e quem sumiu (3 a 6 dias, 7 dias ou mais, ainda sem registro). */
const churchOverview = async (user, now = new Date()) => {
  const church = await prisma().church.findUnique({ where: { id: requireChurch(user) }, select: { id: true, leaderID: true, name: true } });
  if (!church || !canManageChurch(user, church)) throw new ForbiddenError(tr('Esta tela é só para a liderança'));
  const members = await prisma().user.findMany({
    where: { churchId: church.id, role: { in: YOUTH_ROLES }, status: 'active' },
    select: { id: true, name: true, profileImage: true, lastActiveAt: true, congregation: { select: { name: true } } },
    orderBy: { name: 'asc' },
  });
  const person = (m, days) => ({
    id: m.id, name: m.name, profileImage: m.profileImage || null,
    congregation: m.congregation?.name || null, lastActiveAt: m.lastActiveAt || null, days,
  });
  let today = 0;
  let week = 0;
  const away3to6 = [];
  const away7plus = [];
  const never = [];
  for (const m of members) {
    if (!m.lastActiveAt) { never.push(person(m, null)); continue; }
    const days = Math.max(0, daysBetween(m.lastActiveAt, now));
    if (days === 0) today += 1;
    if (days <= 6) week += 1;
    if (days >= 3 && days <= 6) away3to6.push(person(m, days));
    if (days >= 7) away7plus.push(person(m, days));
  }
  const byDays = (a, b) => a.days - b.days || a.name.localeCompare(b.name);
  return {
    church: church.name,
    total: members.length,
    activeToday: today,
    active7d: week,
    away3to6: away3to6.sort(byDays),
    away7plus: away7plus.sort(byDays),
    never,
  };
};

module.exports = { touch, recordViews, myViews, churchOverview, VIEW_KINDS, TOUCH_EVERY_MS, YOUTH_ROLES, daysBetween };
