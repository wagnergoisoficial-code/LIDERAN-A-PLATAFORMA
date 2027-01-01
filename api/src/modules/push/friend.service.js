// Um amigo falou com a pessoa: comentou a publicação, o vídeo ou o story dela, ou orou pelo pedido dela. O celular toca.
// - Curtida e reação não tocam: ficam só no sininho.
// - Um aviso só: todos usam a mesma etiqueta, e o novo ocupa o lugar do anterior na tela ("Ana e mais 2 falaram com você").
// - No máximo um toque por hora: dentro da hora, o aviso só se atualiza, sem som (no iPhone, que não junta avisos, não vai nada).
// - Só das 8h às 21h de Connecticut, para proteger o sono. O que chega de noite vai num aviso só, às 8h,
//   e só para quem não entrou na Fourux depois disso.
// - De quem a pessoa bloqueou, nada.
// - O texto do pedido de oração não aparece na tela bloqueada.
// Quem falou fica em notifications.friendId (ver shared/utils/notifier.js). Não precisa de serviço pago.
const { getPrismaClient } = require('../../config/database');
const push = require('./push.service');
const { perLang, tr } = require('../../shared/i18n');
const { preview } = require('../../shared/utils/notifier');

const prisma = () => getPrismaClient();
const OPENS = 8;
const CLOSES = 21;
const MORNING_UNTIL = 11;   // se o servidor esteve parado às 8h, ainda sai até as 11h
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const TAG = 'amigos';
const TEXT_MAX = 90;        // o que cabe na tela bloqueada sem cortar

const firstName = (name) => String(name || '').trim().split(/\s+/)[0];
// Carregado na hora: o desafio também usa o notifier
const clockOf = (now) => require('../engage/challenge.service').clockOf(now);
const isOpen = (now) => {
  const { hour } = clockOf(now);
  return hour >= OPENS && hour < CLOSES;
};
const time = (value) => new Date(value).getTime();

const FIELDS = { type: true, body: true, linkId: true, linkType: true, friendId: true, isRead: true, createdAt: true };

/** O que os amigos disseram à pessoa desde `since`, do mais antigo para o mais novo (sem quem ela bloqueou). */
const newsOf = async (userId, since) => {
  const [rows, blocks] = await Promise.all([
    prisma().notification.findMany({
      where: { userId, friendId: { not: null }, createdAt: { gte: since } },
      select: FIELDS, orderBy: { createdAt: 'desc' }, take: 100,
    }),
    prisma().blockedUser.findMany({ where: { blockerId: userId }, select: { blockedId: true } }),
  ]);
  const blocked = new Set(blocks.map((b) => b.blockedId));
  return rows.filter((r) => !blocked.has(r.friendId)).reverse();
};

/** As 8h seguintes a um momento da noite: a hora em que o aviso da manhã sai. */
const openingAfter = (at) => {
  const { hour, minute } = clockOf(new Date(at));
  const hours = hour >= CLOSES ? 24 - hour + OPENS : OPENS - hour;
  return at - (at % MINUTE_MS) + (hours * 60 - minute) * MINUTE_MS;
};

/**
 * A última novidade toca? Só se o último toque foi há uma hora ou mais.
 * O que chegou de noite conta como o toque das 8h, a não ser que a pessoa já o tivesse visto antes dessa hora.
 */
const rings = (news, seenAt = 0) => {
  let last = -Infinity;
  let ring = false;
  for (const n of news) {
    const at = time(n.createdAt);
    if (!isOpen(new Date(at))) {
      const opens = openingAfter(at);
      if (seenAt < at || seenAt >= opens) last = Math.max(last, opens);
      continue;
    }
    ring = at - last >= HOUR_MS;
    if (ring) last = at;
  }
  return ring;
};

const urlOf = (n) => {
  if (n.linkType === 'post' && n.linkId) return `/post/${encodeURIComponent(n.linkId)}`;
  return push.urlFor(n.linkType, n.linkId);
};

const oneTitle = (n, name) => {
  if (n.type === 'praying') return tr('{0} está orando por você', name);
  if (n.type === 'story') return tr('{0} comentou no seu story', name);
  return n.linkType === 'video' ? tr('{0} comentou seu vídeo', name) : tr('{0} comentou sua publicação', name);
};

/** O aviso: uma novidade diz o que foi; várias viram uma frase só, com os nomes e a conta. names: { id: nome }. */
const messageOf = (news, names) => {
  const last = news[news.length - 1];
  if (news.length === 1) {
    return { title: oneTitle(last, names[last.friendId]), body: last.type === 'praying' ? tr('Você não está só. Toque para ver.') : preview(last.body, TEXT_MAX) };
  }
  // Quem falou por último vem primeiro
  const people = [...new Set(news.map((n) => n.friendId).reverse())].map((id) => names[id]);
  const title = people.length === 1 ? tr('{0} falou com você', people[0])
    : people.length === 2 ? tr('{0} e {1} falaram com você', people[0], people[1])
    : tr('{0} e mais {1} falaram com você', people[0], people.length - 1);
  const prayers = news.filter((n) => n.type === 'praying').length;
  const comments = news.length - prayers;
  const said = comments === 1 ? tr('1 comentário') : tr('{0} comentários', comments);
  const prayed = prayers === 1 ? tr('1 oração por você') : tr('{0} orações por você', prayers);
  return { title, body: !prayers ? said : !comments ? prayed : tr('{0} e {1}', said, prayed) };
};

const send = async (userId, news, quiet) => {
  const ids = [...new Set(news.map((n) => n.friendId))];
  const people = await prisma().user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  const found = Object.fromEntries(people.map((p) => [p.id, firstName(p.name)]));
  const known = news.filter((n) => found[n.friendId]);
  if (!known.length) return { sent: 0 };
  const urls = [...new Set(known.map(urlOf))];
  return push.sendToUsers([userId], perLang(() => ({ ...messageOf(known, found), url: urls.length === 1 ? urls[0] : '/', tag: TAG, quiet })));
};

/** Chamado logo depois de gravar o aviso no sininho. Nunca faz falhar o comentário ou a oração. */
const arrived = async (userId, now = new Date()) => {
  try {
    if (!isOpen(now)) return { sent: 0, skipped: 'hora' };
    const person = await prisma().user.findUnique({ where: { id: userId }, select: { status: true, lastActiveAt: true } });
    if (!person || (person.status && person.status !== 'active')) return { sent: 0 };
    const news = await newsOf(userId, new Date(now.getTime() - DAY_MS));
    if (!news.length) return { sent: 0 };
    // O texto conta só o que chegou depois da última visita (o que a pessoa já viu não volta)
    const seenAt = person.lastActiveAt ? time(person.lastActiveAt) : 0;
    const fresh = news.filter((n) => !n.isRead && time(n.createdAt) > seenAt);
    return await send(userId, fresh.length ? fresh : news.slice(-1), !rings(news, seenAt));
  } catch (error) {
    console.error('Aviso de amigo: falha ao mandar ao celular:', error.message);
    return { sent: 0 };
  }
};

/** Às 8h, uma vez por dia: o que os amigos disseram durante a noite, num aviso só. */
const morningTick = async (now = new Date()) => {
  const { hour, minute } = clockOf(now);
  if (hour < OPENS || hour >= MORNING_UNTIL) return { skipped: 'hora' };
  const points = require('../points/points.service');
  try {
    await prisma().appSetting.create({ data: { key: `amigos-manha:${points.dayOf(now)}`, value: now.toISOString() } });
  } catch (error) {
    if (error?.code === 'P2002') return { skipped: 'feito' };
    throw error;
  }
  const until = new Date(now.getTime() - ((hour - OPENS) * 60 + minute) * MINUTE_MS);
  const since = new Date(until.getTime() - (24 - CLOSES + OPENS) * HOUR_MS);
  const rows = await prisma().notification.findMany({
    where: { friendId: { not: null }, isRead: false, createdAt: { gte: since, lt: until }, user: { status: 'active', pushSubscriptions: { some: {} } } },
    select: { userId: true, createdAt: true, user: { select: { lastActiveAt: true } } },
    orderBy: { createdAt: 'asc' },
  });
  const latest = new Map(rows.map((r) => [r.userId, r]));
  let sent = 0;
  for (const [userId, row] of latest) {
    // Entrou depois do último comentário: já viu
    if (row.user?.lastActiveAt && time(row.user.lastActiveAt) >= time(row.createdAt)) continue;
    try {
      const seenAt = row.user?.lastActiveAt ? time(row.user.lastActiveAt) : 0;
      const news = (await newsOf(userId, since)).filter((n) => !n.isRead && time(n.createdAt) < until.getTime() && time(n.createdAt) > seenAt);
      if (news.length && (await send(userId, news, false)).sent) sent += 1;
    } catch (error) {
      console.error('Aviso de amigo: falha no aviso da manhã:', error.message);
    }
  }
  return { sent };
};

let timer = null;
const startScheduler = () => {
  if (timer || process.env.NODE_ENV === 'test') return;
  const run = () => morningTick().catch((error) => console.error('Aviso de amigo: falha no aviso da manhã:', error.message));
  timer = setInterval(run, 5 * MINUTE_MS);
  timer.unref?.();
  setTimeout(run, 100 * 1000).unref?.();
};

module.exports = { OPENS, CLOSES, TAG, arrived, morningTick, messageOf, rings, startScheduler };
