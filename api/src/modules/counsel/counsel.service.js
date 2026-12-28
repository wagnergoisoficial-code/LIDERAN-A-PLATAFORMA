// "Precisa conversar?": o jovem escolhe uma pessoa da lista de conselheiros (o líder monta a lista)
// e a conversa vai para o PV dela, com as regras do PV (mesma comunidade, bloqueios, menores guardados).
// O líder vê um relatório por trimestre: quantas conversas cada um recebeu e respondeu em até 24 horas.
// O relatório nunca mostra quem pediu nem o que foi escrito.
const { getPrismaClient } = require('../../config/database');
const { ValidationError, NotFoundError, ForbiddenError } = require('../../shared/errors/AppError');
const { requireChurch, canManageChurch } = require('../../shared/utils/church.util');
const { notifyUser } = require('../../shared/utils/notifier');
const { labelOf } = require('../cargos/cargo-title.service');
const conversationService = require('../conversations/conversation.service');
const { dayOf } = require('../points/points.service');
const { perLang, tr } = require('../../shared/i18n');

const HOUR_MS = 60 * 60 * 1000;
const QUARTER = /^(\d{4})-Q([1-4])$/;
const PERSON = { id: true, name: true, profileImage: true, cargoTitle: true };

const prisma = () => getPrismaClient();
const person = (u) => ({ id: u.id, name: u.name, profileImage: u.profileImage || null, title: labelOf(u.cargoTitle) });

const quarterOf = (date = new Date()) => {
  const [y, m] = dayOf(date).split('-').map(Number);
  return `${y}-Q${Math.floor((m - 1) / 3) + 1}`;
};
const shiftQuarter = (quarter, n) => {
  const [, y, q] = QUARTER.exec(quarter).map(Number);
  const index = y * 4 + (q - 1) + n;
  return `${Math.floor(index / 4)}-Q${(index % 4) + 1}`;
};

const leaderChurch = async (user) => {
  const church = await prisma().church.findUnique({ where: { id: requireChurch(user) }, select: { id: true, leaderID: true } });
  if (!church || !canManageChurch(user, church)) throw new ForbiddenError(tr('Só o líder cuida da lista de conselheiros'));
  return church;
};

/** A lista que o jovem vê (sem ele próprio). */
const counselors = async (user) => {
  const churchId = requireChurch(user);
  const list = await prisma().user.findMany({
    where: { churchId, counselor: true, status: 'active', id: { not: user.id } },
    select: PERSON,
    orderBy: { name: 'asc' },
  });
  return list.map(person);
};

const ask = async (user, { counselorId, content } = {}) => {
  const churchId = requireChurch(user);
  const text = typeof content === 'string' ? content.trim() : '';
  if (text.length < 2) throw new ValidationError(tr('Escreva uma mensagem (pode ser só um oi)'));
  if (text.length > 1000) throw new ValidationError(tr('A mensagem pode ter no máximo 1000 caracteres'));
  const counselor = counselorId ? await prisma().user.findUnique({
    where: { id: String(counselorId) },
    select: { id: true, churchId: true, counselor: true, status: true },
  }) : null;
  if (!counselor || counselor.churchId !== churchId || !counselor.counselor || counselor.id === user.id || counselor.status !== 'active') {
    throw new NotFoundError(tr('Escolha uma das pessoas da lista'));
  }

  const conversation = await conversationService.start(user, counselor.id);
  // Sem o aviso de "nova mensagem": o aviso abaixo já vai para o celular do conselheiro
  await conversationService.send(user, conversation.id, text, {}, { push: false });
  await prisma().counselRequest.create({ data: { churchId, youthId: user.id, counselorId: counselor.id, conversationId: conversation.id } });
  await notifyUser(counselor.id, perLang(() => ({
    type: 'counsel',
    title: tr('💬 {0} precisa conversar com você', user.name),
    body: tr('Responda no PV. Uma resposta no mesmo dia faz diferença.'),
    linkId: conversation.id,
    linkType: 'conversation',
    push: true,
  })));
  return { conversationId: conversation.id };
};

/** Para o líder: quem está na lista e quem pode entrar (membros ativos da comunidade). */
const manage = async (user) => {
  const church = await leaderChurch(user);
  const list = await prisma().user.findMany({ where: { churchId: church.id, counselor: true }, select: PERSON, orderBy: { name: 'asc' } });
  return list.map(person);
};

const setCounselor = async (user, memberId, value) => {
  const church = await leaderChurch(user);
  const member = await prisma().user.findUnique({ where: { id: String(memberId || '') }, select: { id: true, churchId: true, status: true, role: true } });
  if (!member || member.churchId !== church.id) throw new NotFoundError(tr('Membro não encontrado'));
  const on = value === true;
  if (on && (member.status !== 'active' || member.role === 'guardian')) throw new ValidationError(tr('Só membros ativos podem atender o "Precisa conversar?"'));
  await prisma().user.update({ where: { id: member.id }, data: { counselor: on } });
  return manage(user);
};

/** Relatório do trimestre (só o líder): por conselheiro, recebidas, respondidas em até 24 h, depois disso e sem resposta. */
const report = async (user, { quarter, now = new Date() } = {}) => {
  const church = await leaderChurch(user);
  const current = quarterOf(now);
  const chosen = quarter && QUARTER.test(quarter) ? quarter : current;
  const [, y, q] = QUARTER.exec(chosen).map(Number);
  // Busca com folga de um dia e filtra pelo dia de Connecticut
  const from = new Date(Date.UTC(y, (q - 1) * 3, 1) - 24 * HOUR_MS);
  const to = new Date(Date.UTC(q === 4 ? y + 1 : y, q === 4 ? 0 : q * 3, 1) + 24 * HOUR_MS);
  const requests = (await prisma().counselRequest.findMany({
    where: { churchId: church.id, createdAt: { gte: from, lt: to } },
    select: { counselorId: true, createdAt: true, answeredAt: true },
  })).filter((r) => quarterOf(r.createdAt) === chosen);

  const listed = await prisma().user.findMany({ where: { churchId: church.id, counselor: true }, select: PERSON });
  const extraIds = [...new Set(requests.map((r) => r.counselorId))].filter((id) => !listed.some((u) => u.id === id));
  const extra = extraIds.length ? await prisma().user.findMany({ where: { id: { in: extraIds } }, select: PERSON }) : [];

  const rows = [...listed, ...extra].map((u) => {
    const mine = requests.filter((r) => r.counselorId === u.id);
    const answered = mine.filter((r) => r.answeredAt);
    const hours = answered.map((r) => (new Date(r.answeredAt) - new Date(r.createdAt)) / HOUR_MS);
    return {
      ...person(u),
      received: mine.length,
      onTime: hours.filter((h) => h <= 24).length,
      late: hours.filter((h) => h > 24).length,
      waiting: mine.length - answered.length,
      averageHours: hours.length ? Math.round((hours.reduce((a, b) => a + b, 0) / hours.length) * 10) / 10 : null,
    };
  }).sort((a, b) => b.onTime - a.onTime || a.waiting - b.waiting || a.name.localeCompare(b.name));

  return { quarter: chosen, previous: shiftQuarter(chosen, -1), next: chosen < current ? shiftQuarter(chosen, 1) : null, rows };
};

module.exports = { counselors, ask, manage, setCounselor, report, quarterOf };
