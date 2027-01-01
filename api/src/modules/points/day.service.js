// "Meu dia": cada jovem vê o que fez e o que faltou no dia, e às 21h30 o resumo aparece no sininho.
// O celular não toca a essa hora: é perto de dormir. Só a própria pessoa vê o seu dia.
const { getPrismaClient } = require('../../config/database');
const { notifyUser } = require('../../shared/utils/notifier');
const { ValidationError } = require('../../shared/errors/AppError');
const points = require('./points.service');
const plan = require('../bible/plan.service');
const { perLang, tr, trData, trKey } = require('../../shared/i18n');

const prisma = () => getPrismaClient();
const SUMMARY_AT = { hour: 21, minute: 30 }; // depois que o Desafio do dia fecha (21h)
const KEEP_DAYS = 7; // dá para ver o dia de hoje e os 6 anteriores

// O que dá para fazer todo dia (o que não foi feito aparece em "Faltou")
const DAILY = [
  { key: 'desafio', actions: ['desafio', 'desafio_tentei'], label: trKey('Desafio do dia') },
  { key: 'biblia', actions: ['biblia'], label: trKey('Ler a Bíblia') },
  { key: 'pergunta', actions: ['pergunta'], label: trKey('Responder a pergunta do dia') },
  { key: 'publicacao', actions: ['publicacao'], label: trKey('Publicar no feed') },
  { key: 'interacao', actions: ['comentario', 'oracao'], label: trKey('Comentar ou orar pelo pedido de alguém') },
  { key: 'curtida', actions: ['curtida'], label: trKey('Curtir a publicação de alguém') },
  { key: 'story', actions: ['story'], label: trKey('Postar um story') },
  { key: 'missao', actions: ['missao'], label: trKey('Missão do dia (publicar, curtir, story e Bíblia)') },
  { key: 'quiz', actions: ['quiz'], label: trKey('Quiz da Bíblia (Jogos)') },
];
const SHORT = { desafio: trKey('desafio'), biblia: trKey('Bíblia'), pergunta: trKey('pergunta do dia'), publicacao: trKey('publicar'), interacao: trKey('comentar'), curtida: trKey('curtir'), story: 'story', missao: trKey('missão'), quiz: 'quiz' };

const shiftDay = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** O dia de uma pessoa: total, o que fez (com os pontos) e o que faltou (com quanto valia). */
const summaryOf = async (userId, day) => {
  const events = await prisma().pointEvent.findMany({
    where: { userId, day },
    select: { action: true, points: true },
  });
  const byAction = {};
  for (const e of events) {
    const a = (byAction[e.action] = byAction[e.action] || { times: 0, points: 0 });
    a.times += 1; a.points += e.points;
  }
  const done = [];
  const missing = [];
  const counted = new Set();
  for (const item of DAILY) {
    const times = item.actions.reduce((n, a) => n + (byAction[a]?.times || 0), 0);
    const got = item.actions.reduce((n, a) => n + (byAction[a]?.points || 0), 0);
    const rule = points.RULES[item.actions[0]];
    const max = rule.maxPoints || rule.points * rule.cap;
    item.actions.forEach((a) => counted.add(a));
    if (times) done.push({ key: item.key, label: trData(item.label), times, points: got, max });
    else missing.push({ key: item.key, label: trData(item.label), max });
  }
  // O resto (presença, live, voto, Chama Viva, frutos, marcos…) só aparece quando aconteceu
  for (const [action, a] of Object.entries(byAction)) {
    if (counted.has(action)) continue;
    done.push({ key: action, label: trData(points.RULES[action]?.label) || tr('Pontos'), times: a.times, points: a.points, max: null });
  }
  const total = events.reduce((n, e) => n + e.points, 0);
  return { day, total, done, missing };
};

/** "Meu dia" no app (só os últimos 7 dias). */
const myDay = async (user, rawDay, now = new Date()) => {
  const today = points.dayOf(now);
  const day = rawDay && /^\d{4}-\d{2}-\d{2}$/.test(String(rawDay)) ? String(rawDay) : today;
  if (day > today || day < shiftDay(today, -(KEEP_DAYS - 1))) throw new ValidationError(tr('Dá para ver só os últimos 7 dias'));
  const [summary, month, reading] = await Promise.all([
    summaryOf(user.id, day),
    prisma().pointEvent.aggregate({ where: { userId: user.id, day: points.monthBounds(points.monthOf(now)) }, _sum: { points: true } }),
    // Quem está no plano de leitura: o capítulo que o botão "Bíblia" abre. Sem ele, o dia aparece na mesma
    plan.nextOf(user, now).catch(() => null),
  ]);
  return { ...summary, reading, today, isToday: day === today, oldest: shiftDay(today, -(KEEP_DAYS - 1)), monthTotal: month?._sum?.points || 0 };
};

/** O texto do aviso: o total e um resumo curto do que fez e do que faltou. */
const messageOf = (s) => {
  const did = s.done.map((d) => trData(SHORT[d.key]) || null).filter(Boolean);
  const miss = s.missing.map((m) => trData(SHORT[m.key]));
  const parts = [];
  if (did.length) parts.push(tr('Fez: {0}.', did.join(', ')));
  if (miss.length) parts.push(tr('Faltou: {0}.', miss.join(', ')));
  return { title: tr('🏁 Seu dia na Fourux: +{0} pontos', s.total), body: parts.join(' ') || tr('Toque para ver o seu dia') };
};

/**
 * Às 21h30 de Connecticut: cada jovem que pontuou no dia encontra o seu resumo no sininho, sem tocar no celular
 * (uma vez por dia por comunidade). Quem não pontuou não recebe nada, para o aviso não virar incômodo.
 */
const summaryTick = async (now = new Date()) => {
  const challenge = require('../engage/challenge.service');
  const { hour, minute } = challenge.clockOf(now);
  if (hour < SUMMARY_AT.hour || (hour === SUMMARY_AT.hour && minute < SUMMARY_AT.minute)) return 0;
  const day = points.dayOf(now);
  const churches = await prisma().church.findMany({ select: { id: true } });
  let sent = 0;
  for (const church of churches) {
    const row = await challenge.ensureChallenge(church.id, day);
    const claimed = await prisma().dailyChallenge.updateMany({ where: { id: row.id, summaryAt: null }, data: { summaryAt: now } });
    if (!claimed.count) continue;
    const scored = await prisma().pointEvent.groupBy({ by: ['userId'], where: { churchId: church.id, day }, _sum: { points: true } });
    const ids = scored.filter((r) => (r._sum?.points || 0) > 0).map((r) => r.userId);
    const active = await prisma().user.findMany({ where: { id: { in: ids }, status: 'active', role: { in: ['member', 'leader'] } }, select: { id: true } });
    for (const { id } of active) {
      const s = await summaryOf(id, day);
      if (!s.total) continue;
      await notifyUser(id, perLang(() => ({ type: 'points_day', ...messageOf(s), linkId: day, linkType: 'meu_dia' })));
      sent += 1;
    }
  }
  return sent;
};

let timer = null;
const startScheduler = () => {
  if (timer || process.env.NODE_ENV === 'test') return;
  const run = () => summaryTick().catch((error) => console.error('Meu dia: falha no resumo:', error.message));
  timer = setInterval(run, 5 * 60 * 1000);
  timer.unref?.();
  setTimeout(run, 90 * 1000).unref?.();
};

module.exports = { DAILY, SUMMARY_AT, summaryOf, myDay, messageOf, summaryTick, startScheduler };
