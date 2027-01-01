// O aviso da festa da igreja campeã no celular dos jovens. Quem manda é o líder, no cartão da campeã (feed), para todos
// ou só para os campeões:
// - só nos dias da festa (os 3 primeiros do mês) e das 8h às 21h de Connecticut: há menores na lista;
// - cada grupo recebe uma vez por mês: a marca fica guardada antes de mandar, e dois toques não mandam dois avisos;
// - o campeão lê os parabéns, com o seu nome e o que somou; quem não ganhou lê que a corrida recomeçou, sem comparação.
const { getPrismaClient } = require('../../config/database');
const { notifyUser } = require('../../shared/utils/notifier');
const { canManageChurch } = require('../../shared/utils/church.util');
const { ValidationError, ForbiddenError } = require('../../shared/errors/AppError');
const { YOUTH_ROLES } = require('../activity/activity.service');
const { clockOf } = require('../engage/challenge.service');
const points = require('./points.service');
const { perLang, tr, locale } = require('../../shared/i18n');

const prisma = () => getPrismaClient();
const FROM_HOUR = 8;
const TO_HOUR = 21;
const SHOW_POINTS_FROM = 30; // um Desafio do dia; com menos do que isso, "você somou 2 pontos" soa a ironia
const GROUPS = ['champions', 'others'];

const keyOf = (churchId, month, group) => `champion-notice:${churchId}:${month}:${group}`;

const managedChurch = async (user) => {
  if (!user?.churchId) return null;
  const church = await prisma().church.findUnique({ where: { id: user.churchId }, select: { id: true, leaderID: true } });
  return church && canManageChurch(user, church) ? church : null;
};

const firstName = (name) => {
  const first = String(name || '').trim().split(/\s+/)[0];
  return first.charAt(0).toLocaleUpperCase('pt-BR') + first.slice(1);
};
const monthName = (month) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString(locale(), { month: 'long' });

const titleOf = (champ) => {
  const last = champ.churches.length - 1;
  const names = last > 0 ? `${champ.churches.slice(0, last).join(', ')}${tr(' e ')}${champ.churches[last]}` : champ.churches[0];
  return last > 0 ? tr('🏆 {0}, campeãs de {1}', names, monthName(champ.month)) : tr('🏆 {0}, campeã de {1}', names, monthName(champ.month));
};

/** O texto para quem ganhou. mine: os pontos da pessoa, já escritos ('' quando são poucos: fica só o total da igreja). */
const championText = (champ, name, mine) => {
  const total = champ.points.toLocaleString(locale());
  return {
    title: titleOf(champ),
    body: mine
      ? tr('Parabéns, {0}! Você somou {1} dos {2} pontos. Toque para ver a festa.', name, mine, total)
      : tr('Parabéns, {0}! Sua igreja fez {1} pontos. Toque para ver a festa.', name, total),
  };
};

/** O texto para os outros jovens. thisMonth: o mês que acabou de começar. */
const otherText = (champ, name, thisMonth) => ({
  title: titleOf(champ),
  body: tr('{0}, o placar zerou e a corrida de {1} começou. Toque para ver a festa.', name, monthName(thisMonth)),
});

/** Os jovens da comunidade, separados: os da campeã e os outros (também quem ainda não escolheu a igreja). */
const youthOf = async (churchId, champ) => {
  const people = await prisma().user.findMany({
    where: { churchId, status: 'active', role: { in: YOUTH_ROLES } },
    select: { id: true, name: true, congregationId: true, _count: { select: { pushSubscriptions: true } } },
  });
  const won = (p) => champ.ids.includes(p.congregationId);
  return { champions: people.filter(won), others: people.filter((p) => !won(p)) };
};

/**
 * O que o líder vê antes de mandar, para cada grupo: o texto, quantos jovens recebem, em quantos o celular toca (os
 * outros encontram o aviso no sininho) e se já foi. Para quem não é líder, ou fora dos dias da festa, null.
 */
const preview = async (user, { now = new Date() } = {}) => {
  const church = await managedChurch(user);
  const champ = church && await points.championOf(church.id, now);
  if (!champ) return null;
  const youth = await youthOf(church.id, champ);
  const text = { champions: championText(champ, tr('(nome)'), tr('(os pontos dele)')), others: otherText(champ, tr('(nome)'), points.monthOf(now)) };
  const groups = await Promise.all(GROUPS.map(async (group) => [group, {
    people: youth[group].length,
    phones: youth[group].filter((p) => p._count.pushSubscriptions > 0).length,
    sent: !!(await prisma().appSetting.findUnique({ where: { key: keyOf(church.id, champ.month, group) } })),
    ...text[group],
  }]));
  return Object.fromEntries(groups);
};

/** Reserva o aviso do grupo antes de mandar: só quem consegue guardar a marca manda. */
const claim = async (key, now) => {
  try {
    await prisma().appSetting.create({ data: { key, value: now.toISOString() } });
    return true;
  } catch (error) {
    if (error?.code === 'P2002') return false;
    throw error;
  }
};

/** Manda o aviso: a todos os jovens (all) ou só aos da campeã. Devolve quantos receberam agora. */
const send = async (user, { all = false, now = new Date() } = {}) => {
  const church = await managedChurch(user);
  if (!church) throw new ForbiddenError(tr('Só o líder pode mandar este aviso'));
  const champ = await points.championOf(church.id, now);
  if (!champ) throw new ValidationError(tr('A festa da campeã é só nos 3 primeiros dias do mês'));
  const { hour } = clockOf(now);
  if (hour < FROM_HOUR || hour >= TO_HOUR) throw new ValidationError(tr('Este aviso só sai das 8h às 21h'));

  const youth = await youthOf(church.id, champ);
  const scored = await prisma().pointEvent.groupBy({
    by: ['userId'], where: { churchId: church.id, day: points.monthBounds(champ.month), congregationId: { in: champ.ids } }, _sum: { points: true },
  });
  const textFor = {
    champions: (person) => {
      const mine = scored.find((s) => s.userId === person.id)?._sum?.points || 0;
      return championText(champ, firstName(person.name), mine >= SHOW_POINTS_FROM ? mine.toLocaleString(locale()) : '');
    },
    others: (person) => otherText(champ, firstName(person.name), points.monthOf(now)),
  };
  let people = 0;
  for (const group of all ? GROUPS : ['champions']) {
    if (!youth[group].length || !(await claim(keyOf(church.id, champ.month, group), now))) continue;
    for (const person of youth[group]) {
      await notifyUser(person.id, perLang(() => ({ type: 'champion', ...textFor[group](person), linkType: 'post', push: true, tag: `campea-${champ.month}` })));
      people += 1;
    }
  }
  if (!people) throw new ValidationError(tr('O aviso deste mês já foi enviado'));
  return { people };
};

module.exports = { preview, send, championText, otherText };
