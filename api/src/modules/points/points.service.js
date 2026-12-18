// Pontos do campeonato das igrejas (Sede, Waterbury, Chicopee…): cada ação do jovem soma para ele e
// para a igreja dele. Limites por dia impedem trapaça; o placar é do mês (zera no dia 1).
// Dar ponto nunca pode estragar a ação principal: erros aqui ficam só no registo.
const { getPrismaClient } = require('../../config/database');
const { requireChurch, canManageChurch } = require('../../shared/utils/church.util');
const { ValidationError, ForbiddenError } = require('../../shared/errors/AppError');

const TIME_ZONE = 'America/New_York';
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

// group: ações que partilham o mesmo limite por dia
const RULES = {
  presenca: { points: 10, cap: 3, group: 'presenca', label: 'Presença no culto' },
  biblia: { points: 2, cap: 10, group: 'biblia', label: 'Ler um capítulo da Bíblia' },
  voto: { points: 2, cap: 20, group: 'voto', label: 'Votar numa ideia ou enquete' },
  publicacao: { points: 3, cap: 2, group: 'publicacao', label: 'Publicar no feed' },
  comentario: { points: 1, cap: 5, group: 'interacao', label: 'Comentar a publicação de alguém' },
  oracao: { points: 1, cap: 5, group: 'interacao', label: 'Orar pelo pedido de alguém' },
  visitante: { points: 50, cap: 5, group: 'visitante', label: 'Levar um visitante ao culto (a secretaria confirma)' },
  palavra: { points: 1, cap: 1, group: 'palavra', label: 'Enviar uma palavra profética' },
  pergunta: { points: 3, cap: 1, group: 'pergunta', label: 'Responder a pergunta do dia' },
  live: { points: 10, cap: 2, group: 'live', label: 'Digitar a palavra-código da live' },
  // Chama Viva: cada dia aceso da dupla e os marcos (7, 21, 40 e 100 dias)
  chama: { points: 2, cap: 1, group: 'chama', label: 'Dia de Chama Viva acesa (dupla)' },
  chama_7: { points: 10, cap: 1, group: 'chama_marco', label: 'Chama Viva: 7 dias' },
  chama_21: { points: 25, cap: 1, group: 'chama_marco', label: 'Chama Viva: 21 dias' },
  chama_40: { points: 50, cap: 1, group: 'chama_marco', label: 'Chama Viva: 40 dias' },
  chama_100: { points: 100, cap: 1, group: 'chama_marco', label: 'Chama Viva: 100 dias' },
  // Árvore da Mocidade: quem você trouxe veio ao culto (fruto dourado) e os marcos de 1, 5 e 10 dourados
  fruto_dourado: { points: 20, cap: 20, group: 'fruto', label: 'Fruto dourado: quem você trouxe veio ao culto' },
  fruto_1: { points: 20, cap: 3, group: 'fruto_marco', label: 'Árvore: 1º fruto dourado' },
  fruto_5: { points: 50, cap: 3, group: 'fruto_marco', label: 'Árvore: 5 frutos dourados' },
  fruto_10: { points: 100, cap: 3, group: 'fruto_marco', label: 'Árvore: 10 frutos dourados' },
};

const prisma = () => getPrismaClient();

/** Dia em Connecticut (AAAA-MM-DD). */
const dayOf = (date = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);

const monthOf = (date = new Date()) => dayOf(date).slice(0, 7);

const monthBounds = (month) => {
  const [y, m] = month.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return { gte: `${month}-01`, lt: `${next}-01` };
};

const previousMonth = (month) => {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};

/**
 * Dá os pontos de uma ação (uma vez por refId). day: o dia a que o ponto pertence (ex.: o dia do culto).
 * Devolve { points, congregation } ou null se não deu (limite do dia, repetido, sem comunidade…).
 */
const award = async ({ userId, action, refId, day = null, now = new Date() }) => {
  const rule = RULES[action];
  if (!rule || !userId || !refId) return null;
  try {
    const user = await prisma().user.findUnique({
      where: { id: userId },
      select: { id: true, churchId: true, congregationId: true, status: true, role: true, congregation: { select: { name: true } } },
    });
    if (!user?.churchId || user.role === 'guardian' || (user.status && user.status !== 'active')) return null;
    const when = day || dayOf(now);
    const groupActions = Object.keys(RULES).filter((a) => RULES[a].group === rule.group);
    const today = await prisma().pointEvent.count({ where: { userId, day: when, action: { in: groupActions } } });
    if (today >= rule.cap) return null;
    await prisma().pointEvent.create({
      data: {
        action, points: rule.points, refId: String(refId), day: when,
        userId, churchId: user.churchId, congregationId: user.congregationId || null,
      },
    });
    return { points: rule.points, congregation: user.congregation?.name || null };
  } catch (error) {
    if (error?.code !== 'P2002') console.error('Não foi possível dar os pontos:', action, error.message);
    return null;
  }
};

/** Tira os pontos de uma ação desfeita (publicação apagada, oração retirada, presença desmarcada). */
const revoke = async ({ userId, action, refId }) => {
  if (!userId || !refId) return;
  try {
    await prisma().pointEvent.deleteMany({ where: { userId, action, refId: String(refId) } });
  } catch (error) {
    console.error('Não foi possível tirar os pontos:', action, error.message);
  }
};

/** Quem escolheu a igreja agora: os pontos do mês que ainda não tinham igreja passam para ela. */
const claimForCongregation = async (userId, congregationId, now = new Date()) => {
  try {
    await prisma().pointEvent.updateMany({
      where: { userId, congregationId: null, day: monthBounds(monthOf(now)) },
      data: { congregationId },
    });
  } catch (error) {
    console.error('Não foi possível passar os pontos para a igreja:', error.message);
  }
};

const totalsByCongregation = async (churchId, month) => {
  const rows = await prisma().pointEvent.groupBy({
    by: ['congregationId'],
    where: { churchId, day: monthBounds(month), congregationId: { not: null } },
    _sum: { points: true },
  });
  return Object.fromEntries(rows.map((r) => [r.congregationId, r._sum.points || 0]));
};

/** Placar do mês: as igrejas, os pontos de quem vê, os 3 jovens com mais pontos e a campeã do mês passado. */
const scoreboard = async (user, { month, now = new Date() } = {}) => {
  const churchId = requireChurch(user);
  const current = month && MONTH.test(month) ? month : monthOf(now);
  const congregations = await prisma().congregation.findMany({ where: { churchId }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
  const [totals, lastTotals, mine, top] = await Promise.all([
    totalsByCongregation(churchId, current),
    totalsByCongregation(churchId, previousMonth(current)),
    prisma().pointEvent.aggregate({ where: { userId: user.id, day: monthBounds(current) }, _sum: { points: true } }),
    prisma().pointEvent.groupBy({
      by: ['userId'], where: { churchId, day: monthBounds(current) }, _sum: { points: true },
      orderBy: { _sum: { points: 'desc' } }, take: 3,
    }),
  ]);

  const churches = congregations
    .map((c) => ({ id: c.id, name: c.name, points: totals[c.id] || 0 }))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  const people = top.length
    ? await prisma().user.findMany({ where: { id: { in: top.map((t) => t.userId) } }, select: { id: true, name: true, profileImage: true } })
    : [];
  const champ = congregations
    .map((c) => ({ id: c.id, name: c.name, points: lastTotals[c.id] || 0 }))
    .sort((a, b) => b.points - a.points)[0];

  return {
    month: current,
    churches,
    myPoints: mine._sum.points || 0,
    myCongregationId: user.congregationId || null,
    top: top.map((t) => ({ ...people.find((p) => p.id === t.userId), points: t._sum.points || 0 })).filter((t) => t.id),
    lastChampion: champ && champ.points > 0 ? { name: champ.name, points: champ.points, month: previousMonth(current) } : null,
    rules: Object.values(RULES).map(({ label, points, cap, group }) => ({ label, points, cap, shared: group === 'interacao' })),
  };
};

/**
 * Zerar o campeonato (ex.: no dia do lançamento): apaga todos os pontos da comunidade.
 * Só o líder, e só escrevendo ZERAR. Não dá para desfazer.
 */
const reset = async (user, confirm, { flame = false } = {}) => {
  const church = await prisma().church.findUnique({ where: { id: requireChurch(user) }, select: { id: true, leaderID: true } });
  if (!church || !canManageChurch(user, church)) throw new ForbiddenError('Só o líder pode zerar os pontos');
  if (String(confirm || '').trim().toUpperCase() !== 'ZERAR') throw new ValidationError('Para confirmar, escreva ZERAR');
  const { count } = await prisma().pointEvent.deleteMany({ where: { churchId: church.id } });
  // Também os testes da Chama Viva: duplas, convites, dias e missões da comunidade (todos recomeçam do zero)
  let pairs = 0;
  if (flame === true) {
    await prisma().flameDay.deleteMany({ where: { pair: { churchId: church.id } } });
    pairs = (await prisma().flamePair.deleteMany({ where: { churchId: church.id } })).count;
    await prisma().flameMission.deleteMany({ where: { user: { churchId: church.id } } });
  }
  return { deleted: count, pairs };
};

/** Os pontos do mês de quem vê, com as últimas ações: o site mostra "+3 pontos" quando o total sobe. */
const me = async (user, { now = new Date() } = {}) => {
  const month = monthOf(now);
  if (!user?.churchId) return { month, total: 0, congregation: null, recent: [] };
  const where = { userId: user.id, day: monthBounds(month) };
  const [sum, recent, who] = await Promise.all([
    prisma().pointEvent.aggregate({ where, _sum: { points: true } }),
    prisma().pointEvent.findMany({ where, orderBy: { createdAt: 'desc' }, take: 10, select: { action: true, points: true, createdAt: true } }),
    prisma().user.findUnique({ where: { id: user.id }, select: { congregation: { select: { name: true } } } }),
  ]);
  return {
    month,
    total: sum?._sum?.points || 0,
    congregation: who?.congregation?.name || null,
    recent: recent.map((e) => ({ action: e.action, label: RULES[e.action]?.label || 'Pontos', points: e.points, at: e.createdAt })),
  };
};

module.exports = { RULES, award, revoke, claimForCongregation, scoreboard, reset, me, dayOf, monthOf, monthBounds };
