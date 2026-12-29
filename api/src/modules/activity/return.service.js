// Aviso de retorno: quem está há 3 dias sem entrar recebe UM aviso no celular com o destaque do dia
// (aniversário de hoje, novidade da liderança ou pedido de oração novo).
// - De 3 a 6 dias sem entrar. A partir de 7 dias, só a lista "Quem está entrando" (a liderança chama).
// - No máximo um aviso a cada 7 dias por pessoa (users.returnPushAt).
// - Sem destaque no dia, não sai aviso: tenta no dia seguinte, enquanto a pessoa não chegar aos 7 dias.
// - Só para quem ligou as notificações no celular.
// Corre no próprio servidor, uma vez por dia, a partir das 16h de Connecticut (sem serviço pago).
const { getPrismaClient } = require('../../config/database');
const { notifyUser, preview } = require('../../shared/utils/notifier');
const { plainText } = require('../../shared/utils/mentions');
const { birthdayIn } = require('../../shared/utils/birthday.util');
const points = require('../points/points.service');
const { YOUTH_ROLES, daysBetween } = require('./activity.service');
const { perLang, tr } = require('../../shared/i18n');

const prisma = () => getPrismaClient();
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const SEND_HOUR = 16;       // depois da escola e antes dos avisos das 18h, 20h e 21h30
const LAST_HOUR = 20;       // se o servidor esteve parado, ainda sai até as 20h; de noite, não
const AWAY_FROM = 3;
const AWAY_TO = 6;
const EVERY_DAYS = 7;
const FRESH_MS = DAY_MS;    // novidade da liderança e oração: das últimas 24 horas

const firstName = (name) => String(name || '').trim().split(/\s+/)[0];

/** Os destaques de hoje da comunidade, do mais importante para o menos. about: de quem é (a própria pessoa não recebe). */
const highlightsOf = async (church, now) => {
  const since = new Date(now.getTime() - FRESH_MS);
  const today = points.dayOf(now);
  const [people, leaders] = await Promise.all([
    prisma().user.findMany({ where: { churchId: church.id, status: 'active', birthDate: { not: null } }, select: { id: true, name: true, birthDate: true }, orderBy: { name: 'asc' } }),
    prisma().user.findMany({ where: { churchId: church.id, role: { in: ['leader', 'admin'] } }, select: { id: true } }),
  ]);
  const leaderIds = [...new Set([church.leaderID, ...leaders.map((l) => l.id)].filter(Boolean))];
  const born = people.filter((p) => birthdayIn(p.birthDate, Number(today.slice(0, 4))) === Date.parse(`${today}T00:00:00Z`));
  const [cards, news, prayers] = await Promise.all([
    born.length
      ? prisma().post.findMany({ where: { churchId: church.id, type: 'birthday', userId: { in: born.map((p) => p.id) }, createdAt: { gte: new Date(now.getTime() - 3 * DAY_MS) } }, select: { id: true, userId: true }, orderBy: { createdAt: 'desc' } })
      : [],
    prisma().post.findMany({
      where: { churchId: church.id, createdAt: { gte: since, lte: now }, type: { notIn: ['birthday', 'donation'] }, OR: [{ sector: 'lideranca' }, { userId: { in: leaderIds }, sector: null }] },
      select: { id: true, userId: true, content: true, sector: true, isPinned: true }, orderBy: { createdAt: 'desc' }, take: 20,
    }),
    prisma().prayerRequest.findMany({ where: { churchId: church.id, isAnswered: false, createdAt: { gte: since, lte: now } }, select: { id: true, userId: true }, orderBy: { createdAt: 'desc' }, take: 20 }),
  ]);
  // Primeiro o que saiu em nome da Liderança ou foi fixado; depois, o mais novo de um líder
  const official = [...news].sort((a, b) => Number(b.sector === 'lideranca' || b.isPinned) - Number(a.sector === 'lideranca' || a.isPinned));
  return [
    ...born.map((p) => {
      const card = cards.find((c) => c.userId === p.id);
      return {
        kind: 'birthday', about: p.id, linkType: card ? 'tag_post' : 'post', linkId: card?.id || null,
        text: () => ({ title: tr('🎂 Hoje é aniversário de {0}!', firstName(p.name)), body: tr('Passe na Fourux e deixe os seus parabéns.') }),
      };
    }),
    ...official.map((n) => ({
      kind: 'leadership', about: n.userId, linkType: 'tag_post', linkId: n.id,
      text: () => ({ title: tr('📣 Novidade da liderança'), body: preview(plainText(n.content)) || tr('Nova imagem compartilhada') }),
    })),
    // O pedido é íntimo: no celular não vai o nome nem o texto
    ...prayers.map((r) => ({
      kind: 'prayer', about: r.userId, linkType: 'prayer_request', linkId: r.id,
      text: () => ({ title: tr('🙏 Alguém da comunidade pediu oração'), body: tr('Abra a Fourux e ore por essa pessoa hoje.') }),
    })),
  ];
};

/** Quem pode receber hoje: 3 a 6 dias sem entrar, notificações ligadas e nenhum aviso destes nos últimos 7 dias. */
const awayPeople = async (churchId, now) => {
  const rows = await prisma().user.findMany({
    where: {
      churchId, status: 'active', role: { in: YOUTH_ROLES },
      // Folga de um dia de cada lado; a conta certa (dias de calendário da igreja) é feita abaixo
      lastActiveAt: { gte: new Date(now.getTime() - (AWAY_TO + 1) * DAY_MS), lt: new Date(now.getTime() - (AWAY_FROM - 1) * DAY_MS) },
      pushSubscriptions: { some: {} },
    },
    select: { id: true, lastActiveAt: true, returnPushAt: true },
  });
  const limit = now.getTime() - EVERY_DAYS * DAY_MS;
  return rows.filter((u) => {
    const days = daysBetween(u.lastActiveAt, now);
    return days >= AWAY_FROM && days <= AWAY_TO && (!u.returnPushAt || new Date(u.returnPushAt).getTime() <= limit);
  });
};

/** Reserva o aviso da pessoa antes de mandar: com duas instâncias ligadas ao mesmo tempo, só uma manda. */
const claim = async (person, now) => {
  const { count } = await prisma().user.updateMany({
    where: {
      id: person.id,
      lastActiveAt: person.lastActiveAt, // entrou entretanto: já não precisa
      OR: [{ returnPushAt: null }, { returnPushAt: { lte: new Date(now.getTime() - EVERY_DAYS * DAY_MS) } }],
    },
    data: { returnPushAt: now },
  });
  return count > 0;
};

const sendChurch = async (church, now) => {
  const people = await awayPeople(church.id, now);
  if (!people.length) return 0;
  const highlights = await highlightsOf(church, now);
  if (!highlights.length) return 0;
  const blocks = await prisma().blockedUser.findMany({ where: { blockerId: { in: people.map((p) => p.id) } }, select: { blockerId: true, blockedId: true } });
  const hidden = new Set(blocks.map((b) => `${b.blockerId}|${b.blockedId}`));
  let sent = 0;
  for (const person of people) {
    const pick = highlights.find((h) => h.about !== person.id && !hidden.has(`${person.id}|${h.about}`));
    if (!pick || !(await claim(person, now))) continue;
    await notifyUser(person.id, perLang(() => ({ type: 'come_back', ...pick.text(), linkId: pick.linkId, linkType: pick.linkType, push: true, tag: 'volta' })));
    sent += 1;
  }
  return sent;
};

/** Uma vez por dia (a marca do dia fica guardada, mesmo com o servidor reiniciado). */
const runReturnPush = async (now = new Date()) => {
  const { clockOf } = require('../engage/challenge.service');
  const { hour } = clockOf(now);
  if (hour < SEND_HOUR || hour >= LAST_HOUR) return { skipped: 'hora' };
  try {
    await prisma().appSetting.create({ data: { key: `return-push:${points.dayOf(now)}`, value: now.toISOString() } });
  } catch (error) {
    if (error?.code === 'P2002') return { skipped: 'feito' };
    throw error;
  }
  const churches = await prisma().church.findMany({ select: { id: true, leaderID: true } });
  let sent = 0;
  for (const church of churches) {
    // Uma comunidade com problema não deixa as outras sem aviso
    try { sent += await sendChurch(church, now); } catch (error) { console.error('Aviso de retorno: falha numa comunidade:', error.message); }
  }
  return { sent };
};

let timer = null;
const startScheduler = () => {
  if (timer || process.env.NODE_ENV === 'test') return;
  const run = () => runReturnPush().catch((error) => console.error('Aviso de retorno: falha:', error.message));
  timer = setInterval(run, 5 * 60 * 1000);
  timer.unref?.();
  setTimeout(run, 120 * 1000).unref?.();
};

module.exports = { runReturnPush, highlightsOf, startScheduler, SEND_HOUR, AWAY_FROM, AWAY_TO, EVERY_DAYS };
