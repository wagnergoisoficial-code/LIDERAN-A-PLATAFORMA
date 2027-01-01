// Notificações no celular (Web Push). Só para o que importa: posts dos setores, live, PV,
// palavra profética, "Precisa conversar?" e quando um amigo fala com a pessoa (friend.service.js). O resto fica no sininho.
// As chaves do servidor (VAPID) são criadas pelo próprio servidor na primeira vez e guardadas no banco;
// se VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY existirem no ambiente, valem essas.
const webpush = require('web-push');
const { getPrismaClient } = require('../../config/database');
const { ValidationError } = require('../../shared/errors/AppError');
const { tr, byLanguage } = require('../../shared/i18n');

const prisma = () => getPrismaClient();
const SETTING = 'vapid';
const subject = () => process.env.PUSH_CONTACT || `mailto:${process.env.ADMIN_EMAIL || 'admin@fourux.com'}`;

const loadKeys = async () => {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  }
  const found = await prisma().appSetting.findUnique({ where: { key: SETTING } });
  if (found) return JSON.parse(found.value);
  const keys = webpush.generateVAPIDKeys();
  try {
    await prisma().appSetting.create({ data: { key: SETTING, value: JSON.stringify(keys) } });
    return keys;
  } catch (error) {
    // Duas instâncias criaram ao mesmo tempo: fica a primeira
    if (error?.code === 'P2002') return JSON.parse((await prisma().appSetting.findUnique({ where: { key: SETTING } })).value);
    throw error;
  }
};

let keysPromise = null;
const keys = () => {
  if (!keysPromise) keysPromise = loadKeys().catch((error) => { keysPromise = null; throw error; });
  return keysPromise;
};

const publicKey = async () => (await keys()).publicKey;

/** Guarda o aparelho (se o aparelho já era de outra conta, passa para esta). */
const subscribe = async (user, subscription, userAgent) => {
  const endpoint = subscription?.endpoint;
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;
  let url;
  try { url = new URL(endpoint); } catch { url = null; }
  if (!url || url.protocol !== 'https:' || typeof p256dh !== 'string' || typeof auth !== 'string' || !p256dh || !auth || endpoint.length > 1000) {
    throw new ValidationError(tr('Não foi possível ativar as notificações neste aparelho'));
  }
  const data = { userId: user.id, p256dh, auth, userAgent: userAgent ? String(userAgent).slice(0, 200) : null };
  await prisma().pushSubscription.upsert({ where: { endpoint }, create: { endpoint, ...data }, update: data });
};

/** Sair da conta ou desligar: o aparelho deixa de receber (só da própria conta). */
const unsubscribe = async (user, endpoint) => {
  if (typeof endpoint !== 'string' || !endpoint) return;
  await prisma().pushSubscription.deleteMany({ where: { endpoint, userId: user.id } });
};

// Para onde a notificação leva quando tocada
const urlFor = (linkType, linkId) => {
  if (linkType === 'conversation' && linkId) return `/messages?c=${encodeURIComponent(linkId)}`;
  if (linkType === 'idea') return '/ideias';
  if (linkType === 'flame') return '/chama';
  if (linkType === 'tree') return '/arvore';
  if (linkType === 'video') return linkId ? `/videos?v=${encodeURIComponent(linkId)}` : '/videos';
  // Marcação e @menção: abre direto a publicação ou o vídeo
  if (linkType === 'tag_post' && linkId) return `/post/${encodeURIComponent(linkId)}`;
  // Resumo do dia: abre o "Meu dia" daquele dia
  if (linkType === 'meu_dia') return linkId ? `/meu-dia?d=${encodeURIComponent(linkId)}` : '/meu-dia';
  if (linkType === 'tag_video' && linkId) return `/videos?v=${encodeURIComponent(linkId)}`;
  return '/';
};

// iPhone e iPad: o iOS não junta avisos com a mesma etiqueta (falha conhecida, WebKit 258922); cada envio vira mais um na tela
const isApple = (endpoint) => /^https:\/\/[a-z0-9.-]*push\.apple\.com\//i.test(endpoint);

/**
 * Envia para todos os aparelhos das pessoas. Nunca faz falhar a ação principal.
 * payload: { title, body, url, tag, quiet } — tag junta notificações da mesma conversa numa só; quiet atualiza sem tocar
 * (e não vai para o iPhone, onde apareceria como um aviso a mais).
 * Com perLang, cada pessoa recebe no idioma da sua conta.
 */
const sendToUsers = async (userIds, payload) => {
  const ids = [...new Set((userIds || []).filter(Boolean))];
  if (!ids.length || !prisma().pushSubscription) return { sent: 0 };
  let sent = 0;
  for (const group of await byLanguage(prisma(), ids, payload)) {
    sent += (await sendGroup(group.ids, group.payload)).sent;
  }
  return { sent };
};

const sendGroup = async (ids, payload) => {
  try {
    const all = await prisma().pushSubscription.findMany({ where: { userId: { in: ids } } });
    const subs = payload.quiet ? all.filter((s) => !isApple(s.endpoint)) : all;
    if (!subs.length) return { sent: 0 };
    const { publicKey: pub, privateKey } = await keys();
    const body = JSON.stringify({
      title: String(payload.title || 'Fourux').slice(0, 120),
      body: String(payload.body || '').slice(0, 200),
      url: payload.url || '/',
      ...(payload.tag && { tag: String(payload.tag).slice(0, 100) }),
      ...(payload.quiet && { quiet: true }),
    });
    let sent = 0;
    await Promise.all(subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
          vapidDetails: { subject: subject(), publicKey: pub, privateKey },
          TTL: 24 * 60 * 60,
        });
        sent += 1;
      } catch (error) {
        // Aparelho desinstalado ou permissão retirada: o endereço deixa de valer
        if (error?.statusCode === 404 || error?.statusCode === 410) {
          await prisma().pushSubscription.deleteMany({ where: { endpoint: s.endpoint } }).catch(() => {});
        } else {
          console.error('Falha ao enviar notificação ao celular:', error?.statusCode || error?.message);
        }
      }
    }));
    return { sent };
  } catch (error) {
    console.error('Falha nas notificações do celular:', error.message);
    return { sent: 0 };
  }
};

module.exports = { publicKey, subscribe, unsubscribe, sendToUsers, urlFor };
