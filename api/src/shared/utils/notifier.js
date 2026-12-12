const { getPrismaClient } = require('../../config/database');
const push = require('../../modules/push/push.service');

// As notificações nunca devem fazer falhar a ação principal.
// push: true também manda para o celular (só para o que importa; o resto fica no sininho).
const notifyUsers = async (userIds, { type, title, body, linkId = null, linkType = null, push: toPhone = false, tag = null }) => {
  const ids = [...new Set((userIds || []).filter(Boolean))];
  if (!ids.length) return;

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
      })),
    });
  } catch (err) {
    console.error('Falha ao criar notificações:', err.message);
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
