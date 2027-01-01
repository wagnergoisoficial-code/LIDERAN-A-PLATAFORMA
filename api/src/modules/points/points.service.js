// Pontos do campeonato das igrejas (Sede, Waterbury, Chicopee…): cada ação do jovem soma para ele e
// para a igreja dele. Limites por dia impedem trapaça; o placar é do mês (zera no dia 1).
// Dar ponto nunca pode estragar a ação principal: erros aqui ficam só no registo.
const { getPrismaClient } = require('../../config/database');
const { requireChurch, canManageChurch, hasCargo } = require('../../shared/utils/church.util');
const { ValidationError, ForbiddenError } = require('../../shared/errors/AppError');
const { tr, trData, trKey } = require('../../shared/i18n');

const TIME_ZONE = 'America/New_York';
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

// group: ações que partilham o mesmo limite por dia
const RULES = {
  presenca: { points: 10, cap: 3, group: 'presenca', label: trKey('Presença no culto') },
  biblia: { points: 2, cap: 10, group: 'biblia', label: trKey('Ler um capítulo da Bíblia') },
  // Plano de leitura da Bíblia: o bônus de cada semana completa, uma vez por semana (bible/plan.service.js)
  plano_semana: { points: 10, cap: 1, group: 'plano', label: trKey('Plano de leitura: semana completa do Novo Testamento') },
  plano_semana_biblia: { points: 20, cap: 1, group: 'plano', label: trKey('Plano de leitura: semana completa da Bíblia toda') },
  voto: { points: 2, cap: 20, group: 'voto', label: trKey('Votar numa ideia ou enquete') },
  publicacao: { points: 3, cap: 2, group: 'publicacao', label: trKey('Publicar no feed') },
  comentario: { points: 1, cap: 5, group: 'interacao', label: trKey('Comentar a publicação de alguém') },
  oracao: { points: 1, cap: 5, group: 'interacao', label: trKey('Orar pelo pedido de alguém') },
  visitante: { points: 50, cap: 5, group: 'visitante', label: trKey('Levar um visitante ao culto (a secretaria confirma)') },
  palavra: { points: 1, cap: 1, group: 'palavra', label: trKey('Enviar uma palavra profética') },
  pergunta: { points: 3, cap: 1, group: 'pergunta', label: trKey('Responder a pergunta do dia') },
  live: { points: 10, cap: 2, group: 'live', label: trKey('Digitar a palavra-código da live') },
  // Chama Viva: cada dia aceso (dupla ou grupo) e os marcos (7, 21, 40 e 100 dias)
  curtida: { points: 1, cap: 5, group: 'curtida', label: trKey('Curtir a publicação de alguém') },
  story: { points: 2, cap: 1, group: 'story', label: trKey('Postar um story') },
  // Missão do dia: publicar, curtir, postar story e ler a Bíblia no mesmo dia
  missao: { points: 5, cap: 1, group: 'missao', label: trKey('Missão do dia: publicar, curtir, story e Bíblia no mesmo dia') },
  // Desafio do dia (6h às 21h): a maior pontuação do dia; 7 dias seguidos dá bônus
  desafio: { points: 30, cap: 1, group: 'desafio', label: trKey('Desafio do dia (das 6h às 21h)') },
  desafio_tentei: { points: 10, cap: 1, group: 'desafio', label: trKey('Desafio do dia: tentei, mas não consegui') },
  desafio_7: { points: 20, cap: 1, group: 'desafio_marco', label: trKey('Desafio do dia: 7 dias seguidos') },
  chama: { points: 2, cap: 1, group: 'chama', label: trKey('Dia de Chama Viva acesa (dupla ou grupo)') },
  chama_7: { points: 10, cap: 1, group: 'chama_marco', label: trKey('Chama Viva: 7 dias') },
  chama_21: { points: 25, cap: 1, group: 'chama_marco', label: trKey('Chama Viva: 21 dias') },
  chama_40: { points: 50, cap: 1, group: 'chama_marco', label: trKey('Chama Viva: 40 dias') },
  chama_100: { points: 100, cap: 1, group: 'chama_marco', label: trKey('Chama Viva: 100 dias') },
  // Árvore da Mocidade: quem você trouxe veio ao culto (fruto dourado) e os marcos de 1, 5 e 10 dourados
  fruto_dourado: { points: 20, cap: 20, group: 'fruto', label: trKey('Fruto dourado: quem você trouxe veio ao culto') },
  fruto_1: { points: 20, cap: 3, group: 'fruto_marco', label: trKey('Árvore: 1º fruto dourado') },
  fruto_5: { points: 50, cap: 3, group: 'fruto_marco', label: trKey('Árvore: 5 frutos dourados') },
  fruto_10: { points: 100, cap: 3, group: 'fruto_marco', label: trKey('Árvore: 10 frutos dourados') },
  // Quiz da Bíblia (Jogos): cada acerto vale o número do nível (1 no fácil a 5 no ultra difícil), até 20 pontos por dia
  quiz: { points: 5, minPoints: 1, variable: true, maxPoints: 20, cap: 20, group: 'quiz', label: trKey('Quiz da Bíblia: cada acerto vale o nível (1 a 5 pontos)') },
  // Duelo de igrejas ao vivo (Jogos): quem respondeu pelo menos metade das perguntas ganha por jogar; a igreja vencedora ganha mais
  duelo: { points: 5, cap: 2, group: 'duelo', label: trKey('Duelo de igrejas: jogar até o fim') },
  duelo_vitoria: { points: 10, cap: 1, group: 'duelo_vitoria', label: trKey('Duelo de igrejas: a sua igreja venceu') },
  // Conquista de Canaã (Jogos): uma jogada por noite; no fim da semana, a igreja que ficou na frente ganha mais.
  // testing: ainda não aparece na lista de como ganhar pontos (só duas igrejas estão jogando)
  canaa: { points: 5, cap: 1, group: 'canaa', label: trKey('Conquista de Canaã: a jogada da noite'), testing: true },
  canaa_vitoria: { points: 20, cap: 1, group: 'canaa_vitoria', label: trKey('Conquista de Canaã: a sua igreja venceu a semana'), testing: true },
};

const prisma = () => getPrismaClient();

/** O nome da ação no idioma de quem lê. */
const labelOf = (action) => trData(RULES[action]?.label) || tr('Pontos');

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

// As quatro ações da Missão do dia
const MISSION = ['publicacao', 'curtida', 'story', 'biblia'];
const missionDone = async (userId, day) => {
  const done = await prisma().pointEvent.findMany({ where: { userId, day, action: { in: MISSION } }, select: { action: true }, distinct: ['action'] });
  return done.length === MISSION.length;
};

/**
 * Dá os pontos de uma ação (uma vez por refId). day: o dia a que o ponto pertence (ex.: o dia do culto).
 * Devolve { points, congregation } ou null se não deu (limite do dia, repetido, sem comunidade…).
 * points: só nas regras "variable" (ex.: o quiz, que vale o nível); maxPoints limita a soma do dia.
 */
const award = async ({ userId, action, refId, day = null, now = new Date(), points: amount = null }) => {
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
    let value = rule.points;
    if (rule.variable && Number.isInteger(amount)) value = Math.max(rule.minPoints || 1, Math.min(rule.points, amount));
    if (rule.maxPoints) {
      const sum = await prisma().pointEvent.aggregate({ where: { userId, day: when, action: { in: groupActions } }, _sum: { points: true } });
      const left = rule.maxPoints - (sum?._sum?.points || 0);
      if (left <= 0) return null;
      value = Math.min(value, left);
    }
    await prisma().pointEvent.create({
      data: {
        action, points: value, refId: String(refId), day: when,
        userId, churchId: user.churchId, congregationId: user.congregationId || null,
      },
    });
    const result = { points: value, congregation: user.congregation?.name || null };
    // Fechou as quatro ações do dia: ganha a Missão do dia (uma vez por dia)
    if (MISSION.includes(action) && await missionDone(userId, when)) {
      const bonus = await award({ userId, action: 'missao', refId: `missao:${when}`, day: when, now });
      if (bonus) { result.points += bonus.points; result.mission = true; }
    }
    return result;
  } catch (error) {
    if (error?.code !== 'P2002') console.error('Não foi possível dar os pontos:', action, error.message);
    return null;
  }
};

/** Tira os pontos de uma ação desfeita (publicação apagada, oração retirada, presença desmarcada). */
const revoke = async ({ userId, action, refId }) => {
  if (!userId || !refId) return;
  try {
    const gone = await prisma().pointEvent.findMany({ where: { userId, action, refId: String(refId) }, select: { day: true } });
    await prisma().pointEvent.deleteMany({ where: { userId, action, refId: String(refId) } });
    // Apagou a publicação (ou o story) que fechava a Missão do dia: a missão sai junto
    if (MISSION.includes(action)) {
      for (const { day } of gone) {
        if (!(await missionDone(userId, day))) await prisma().pointEvent.deleteMany({ where: { userId, action: 'missao', refId: `missao:${day}` } });
      }
    }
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

// Igrejas que pontuam juntas (ex.: Chicopee soma com a Sede): uma linha só no placar,
// "UMADBRÁS Sede + Chicopee". Os jovens continuam na igreja deles.
const shortName = (name, rootName) => {
  const words = name.split(/\s+/);
  const root = rootName.toLowerCase().split(/\s+/);
  let i = 0;
  while (i < words.length - 1 && i < root.length && words[i].toLowerCase() === root[i]) i += 1;
  return words.slice(i).join(' ');
};
const teamsOf = (congregations) => {
  const byId = Object.fromEntries(congregations.map((c) => [c.id, c]));
  const rootOf = {};
  for (const c of congregations) {
    const target = c.scoreWithId && byId[c.scoreWithId];
    rootOf[c.id] = target && target.id !== c.id && !target.scoreWithId ? target.id : c.id;
  }
  const teams = congregations.filter((c) => rootOf[c.id] === c.id).map((root) => {
    const joined = congregations.filter((c) => c.id !== root.id && rootOf[c.id] === root.id);
    return {
      id: root.id,
      name: joined.length ? `${root.name} + ${joined.map((c) => shortName(c.name, root.name)).join(' + ')}` : root.name,
      ids: [root.id, ...joined.map((c) => c.id)],
    };
  });
  return { teams, rootOf };
};
const sumOf = (totals, ids) => ids.reduce((s, id) => s + (totals?.[id] || 0), 0);

const nextMonth = (month) => {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};

// Campeonato do ano: o placar zera todo mês, mas os pontos ficam guardados e somam até dezembro.
// A 1ª temporada começou no lançamento (dezembro de 2026) e vai até dezembro de 2027; depois, de janeiro a dezembro.
const seasonOf = (month) => {
  if (month <= '2027-12') return { start: '2026-12', end: '2027-12' };
  const y = month.slice(0, 4);
  return { start: `${y}-01`, end: `${y}-12` };
};

/** Soma do ano por igreja e a campeã de cada mês que já terminou. */
const season = async (churchId, teams, current) => {
  const { start, end } = seasonOf(current);
  const rows = await prisma().pointEvent.groupBy({
    by: ['congregationId', 'day'],
    where: { churchId, day: { gte: `${start}-01`, lt: `${nextMonth(end)}-01` }, congregationId: { not: null } },
    _sum: { points: true },
  });
  const total = {};
  const byMonth = {};
  for (const r of rows) {
    const pts = r._sum.points || 0;
    const m = r.day.slice(0, 7);
    total[r.congregationId] = (total[r.congregationId] || 0) + pts;
    byMonth[m] = byMonth[m] || {};
    byMonth[m][r.congregationId] = (byMonth[m][r.congregationId] || 0) + pts;
  }
  const months = [];
  for (let m = start; m < current && m <= end; m = nextMonth(m)) {
    const best = teams
      .map((t) => ({ id: t.id, name: t.name, points: sumOf(byMonth[m], t.ids) }))
      .sort((a, b) => b.points - a.points)[0];
    if (best && best.points > 0) months.push({ month: m, winnerId: best.id, winner: best.name, points: best.points });
  }
  const churches = teams
    .map((t) => ({ id: t.id, name: t.name, points: sumOf(total, t.ids), monthsWon: months.filter((x) => x.winnerId === t.id).length }))
    .sort((a, b) => b.points - a.points || b.monthsWon - a.monthsWon || a.name.localeCompare(b.name));
  return { start, end, churches, months };
};

/** Placar do mês: as igrejas, os pontos de quem vê, os 3 jovens com mais pontos e a campeã do mês passado. */
const scoreboard = async (user, { month, now = new Date() } = {}) => {
  const churchId = requireChurch(user);
  const current = month && MONTH.test(month) ? month : monthOf(now);
  const congregations = await prisma().congregation.findMany({ where: { churchId }, select: { id: true, name: true, scoreWithId: true }, orderBy: { name: 'asc' } });
  const { teams, rootOf } = teamsOf(congregations);
  const [totals, lastTotals, mine, top, year] = await Promise.all([
    totalsByCongregation(churchId, current),
    totalsByCongregation(churchId, previousMonth(current)),
    prisma().pointEvent.aggregate({ where: { userId: user.id, day: monthBounds(current) }, _sum: { points: true } }),
    prisma().pointEvent.groupBy({
      by: ['userId'], where: { churchId, day: monthBounds(current) }, _sum: { points: true },
      orderBy: { _sum: { points: 'desc' } }, take: 3,
    }),
    season(churchId, teams, current),
  ]);

  const churches = teams
    .map((t) => ({ id: t.id, name: t.name, points: sumOf(totals, t.ids) }))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  const people = top.length
    ? await prisma().user.findMany({ where: { id: { in: top.map((t) => t.userId) } }, select: { id: true, name: true, profileImage: true } })
    : [];
  const champ = teams
    .map((t) => ({ id: t.id, name: t.name, points: sumOf(lastTotals, t.ids) }))
    .sort((a, b) => b.points - a.points)[0];

  return {
    month: current,
    churches,
    myPoints: mine._sum.points || 0,
    // Quem é de Chicopee vê a linha "Sede + Chicopee" como a sua
    myCongregationId: user.congregationId ? rootOf[user.congregationId] || user.congregationId : null,
    top: top.map((t) => ({ ...people.find((p) => p.id === t.userId), points: t._sum.points || 0 })).filter((t) => t.id),
    lastChampion: champ && champ.points > 0 ? { name: champ.name, points: champ.points, month: previousMonth(current) } : null,
    rules: Object.values(RULES).filter((r) => !r.testing).map(({ label, points, cap, group, minPoints, maxPoints }) => ({ label: trData(label), points, cap, shared: group === 'interacao', ...(maxPoints ? { minPoints, maxPoints } : {}) })),
    season: year,
  };
};

// Nos primeiros dias do mês, o topo do feed festeja a igreja que ganhou o mês que acabou
const PARTY_DAYS = 3;

/**
 * A campeã do mês que acabou, só nos primeiros dias do mês (dia de Connecticut); depois, null.
 * ids e churches: as igrejas que festejam, e o nome curto delas ("Sede", "Chicopee": as que pontuam juntas ganham
 * juntas; num empate, todas as empatadas).
 */
const championOf = async (churchId, now = new Date()) => {
  const today = dayOf(now);
  if (!churchId || Number(today.slice(8)) > PARTY_DAYS) return null;
  const month = previousMonth(today.slice(0, 7));
  const congregations = await prisma().congregation.findMany({ where: { churchId }, select: { id: true, name: true, scoreWithId: true }, orderBy: { name: 'asc' } });
  const { teams } = teamsOf(congregations);
  if (teams.length < 2) return null;
  const totals = await totalsByCongregation(churchId, month);
  const points = Math.max(...teams.map((t) => sumOf(totals, t.ids)));
  if (points <= 0) return null;
  const ids = teams.filter((t) => sumOf(totals, t.ids) === points).flatMap((t) => t.ids);
  const label = (id) => shortName(congregations.find((c) => c.id === id).name, congregations.find((c) => c.id !== id).name);
  return { month, ids, churches: ids.map(label), points };
};

/** A mesma campeã, para quem está vendo o feed. mine: o que a própria pessoa somou para ela. */
const champion = async (user, { now = new Date() } = {}) => {
  const found = await championOf(user?.churchId, now);
  if (!found) return null;
  const { ids, ...champ } = found;
  const mine = await prisma().pointEvent.aggregate({ where: { userId: user.id, churchId: user.churchId, day: monthBounds(champ.month), congregationId: { in: ids } }, _sum: { points: true } });
  return { ...champ, mine: mine._sum.points || 0 };
};

/**
 * Zerar o campeonato (ex.: no dia do lançamento): apaga todos os pontos da comunidade.
 * Só o líder, e só escrevendo ZERAR. Não dá para desfazer.
 */
const reset = async (user, confirm, { flame = false } = {}) => {
  const church = await prisma().church.findUnique({ where: { id: requireChurch(user) }, select: { id: true, leaderID: true } });
  if (!church || !canManageChurch(user, church)) throw new ForbiddenError(tr('Só o líder pode zerar os pontos'));
  if (String(confirm || '').trim().toUpperCase() !== 'ZERAR') throw new ValidationError(tr('Para confirmar, escreva ZERAR'));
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
    recent: recent.map((e) => ({ action: e.action, label: labelOf(e.action), points: e.points, at: e.createdAt })),
  };
};

/* ─── Pontos de cada jovem (liderança e secretaria) ──────────── */
const staffChurch = async (user) => {
  const church = await prisma().church.findUnique({ where: { id: requireChurch(user) }, select: { id: true, leaderID: true } });
  if (!church || !hasCargo(user, church, 'secretario')) throw new ForbiddenError(tr('Só a liderança e a secretaria veem os pontos de cada jovem'));
  return church;
};

/** A lista: cada jovem com os pontos do mês, de hoje e a igreja (sem igreja: não entra no placar). */
const members = async (user, { now = new Date() } = {}) => {
  const church = await staffChurch(user);
  const month = monthOf(now);
  const today = dayOf(now);
  const [people, byMonth, byToday, lastAt] = await Promise.all([
    prisma().user.findMany({
      where: { churchId: church.id, status: 'active', role: { in: ['member', 'leader'] } },
      select: { id: true, name: true, profileImage: true, congregation: { select: { name: true } } },
      orderBy: { name: 'asc' },
    }),
    prisma().pointEvent.groupBy({ by: ['userId'], where: { churchId: church.id, day: monthBounds(month) }, _sum: { points: true } }),
    prisma().pointEvent.groupBy({ by: ['userId'], where: { churchId: church.id, day: today }, _sum: { points: true } }),
    prisma().pointEvent.groupBy({ by: ['userId'], where: { churchId: church.id, day: monthBounds(month) }, _max: { createdAt: true } }),
  ]);
  const sum = (rows, id) => rows.find((r) => r.userId === id)?._sum?.points || 0;
  const list = people.map((p) => ({
    id: p.id, name: p.name, profileImage: p.profileImage || null,
    congregation: p.congregation?.name || null,
    month: sum(byMonth, p.id), today: sum(byToday, p.id),
    lastAt: lastAt.find((r) => r.userId === p.id)?._max?.createdAt || null,
  })).sort((a, b) => b.month - a.month || a.name.localeCompare(b.name));
  return { month, today, members: list };
};

/** Um jovem: de onde vieram os pontos do mês (por ação) e as últimas 30 ações. */
const memberDetail = async (user, memberId, { now = new Date() } = {}) => {
  const church = await staffChurch(user);
  const person = await prisma().user.findFirst({
    where: { id: String(memberId), churchId: church.id },
    select: { id: true, name: true, profileImage: true, congregation: { select: { name: true } } },
  });
  if (!person) throw new ValidationError(tr('Jovem não encontrado'));
  const month = monthOf(now);
  const where = { userId: person.id, churchId: church.id, day: monthBounds(month) };
  const [byAction, recent] = await Promise.all([
    prisma().pointEvent.groupBy({ by: ['action'], where, _sum: { points: true }, _count: { _all: true } }),
    prisma().pointEvent.findMany({ where, orderBy: { createdAt: 'desc' }, take: 30, select: { action: true, points: true, createdAt: true, congregationId: true } }),
  ]);
  return {
    month,
    person: { id: person.id, name: person.name, profileImage: person.profileImage || null, congregation: person.congregation?.name || null },
    total: byAction.reduce((s, r) => s + (r._sum?.points || 0), 0),
    byAction: byAction
      .map((r) => ({ action: r.action, label: labelOf(r.action), points: r._sum?.points || 0, times: r._count?._all || 0 }))
      .sort((a, b) => b.points - a.points),
    recent: recent.map((e) => ({ label: labelOf(e.action), points: e.points, at: e.createdAt, counted: !!e.congregationId })),
  };
};

module.exports = { RULES, MISSION, award, revoke, claimForCongregation, scoreboard, champion, championOf, reset, me, members, memberDetail, dayOf, monthOf, monthBounds, seasonOf, teamsOf };
