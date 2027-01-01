const { getPrismaClient } = require('../../config/database');
const push = require('../../modules/push/push.service');
const { byLanguage } = require('../i18n');

// As notificações nunca devem fazer falhar a ação principal.
// push: true também manda para o celular (só para o que importa; o resto fica no sininho).
// friend: um amigo falou com a pessoa (comentou ou orou). O celular também toca, com as regras de friend.service.js.
const deliver = async (ids, { type, title, body, linkId = null, linkType = null, push: toPhone = false, tag = null, friend = null }) => {
  if (toPhone) {
    // Sem esperar: enviar para muitos aparelhos não atrasa a resposta
    push.sendToUsers(ids, { title, body: String(body || ''), url: push.urlFor(linkType, linkId), tag }).catch(() => {});
  }

  try {
    await getPrismaClient().notification.createMany({
      data: ids.map((userId) => ({
        userId,
        type,
        title,
        body: String(body || '').slice(0, 200),
        linkId,
        linkType,
        ...(friend && { friendId: friend.id }),
      })),
    });
  } catch (err) {
    console.error('Falha ao criar notificações:', err.message);
    return;
  }
  // Sem esperar, como no push. Carregado na hora: o friend.service usa serviços que usam este ficheiro
  if (friend) ids.forEach((id) => { require('../../modules/push/friend.service').arrived(id).catch(() => {}); });
};

const notifyUsers = async (userIds, payload) => {
  const ids = [...new Set((userIds || []).filter(Boolean))];
  if (!ids.length) return;

  // Cada pessoa recebe no seu idioma (perLang)
  for (const group of await byLanguage(getPrismaClient(), ids, payload)) {
    await deliver(group.ids, group.payload);
  }
};

const notifyUser = (userId, payload) => notifyUsers([userId], payload);

// Notifica todos os membros da comunidade, exceto quem originou a ação
const notifyChurch = async (churchId, exceptUserId, payload) => {
  if (!churchId) return;

  try {
    const members = await getPrismaClient().user.findMany({
      where: { churchId, ...(exceptUserId && { id: { not: exceptUserId } }) },
      select: { id: true },
    });
    await notifyUsers(members.map((m) => m.id), payload);
  } catch (err) {
    console.error('Falha ao notificar a comunidade:', err.message);
  }
};

const preview = (text, size = 80) => {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.length > size ? `${clean.slice(0, size - 1)}…` : clean;
};

module.exports = { notifyUsers, notifyUser, notifyChurch, preview };
