// Stories de 24 horas: foto (com legenda) ou só texto num fundo colorido.
// Todos os jovens da comunidade postam; quem postou vê quem viu. Passadas 24 horas, o story e a
// foto são apagados do banco. Quem postou e a liderança podem apagar antes.
const { getPrismaClient } = require('../../config/database');
const points = require('../points/points.service');
const { notifyUser } = require('../../shared/utils/notifier');
const { requireChurch, canManageChurch } = require('../../shared/utils/church.util');
const { ValidationError, ForbiddenError, NotFoundError } = require('../../shared/errors/AppError');
const tags = require('../tags/tag.service');
const { plainText } = require('../../shared/utils/mentions');
const { currentLang, perLang, tr, trData, trKey } = require('../../shared/i18n');

const prisma = () => getPrismaClient();

const HOURS = 24;
const MAX_TEXT = 200;
// No máximo, ao mesmo tempo, por pessoa (evita encher a barra de alguém)
const MAX_ACTIVE = 15;
const BACKGROUNDS = ['roxo', 'azul', 'verde', 'laranja', 'preto'];
const POSTER_ROLES = ['member', 'leader'];
const PERSON = { id: true, name: true, profileImage: true };
// Curtir (❤️) e reagir: só quem postou vê quem reagiu
const REACTIONS = ['heart', 'fire', 'pray', 'clap', 'laugh'];
const REACTION_EMOJI = { heart: '❤️', fire: '🔥', pray: '🙏', clap: '👏', laugh: '😂' };
const MAX_COMMENT = 300;

/* ─── Música ────────────────────────────────────────────────── */
// Biblioteca do culto: instrumentais do Pixabay (licença livre, sem crédito obrigatório), cortados em
// trechos de 40 s e servidos pelo nosso próprio site. Sem botão de baixar: tocam só dentro do story.
const LIBRARY = require('./music-library.json');
// Openverse (músicas do Jamendo): só licenças que deixam usar junto com a foto e sem fins só pessoais
const OPENVERSE = 'https://api.openverse.org/v1/audio/';
const FREE_LICENSES = ['cc0', 'by'];
const searchCache = new Map();
const SEARCH_TTL = 60 * 60 * 1000;

const trackTitle = (m) => (currentLang() === 'en' ? m.titleEn : m.title);
const musicLibrary = () => LIBRARY.map(({ artist, mood, file, id, ...m }) => ({ id, title: trackTitle(m), artist, mood, url: file, source: 'biblioteca' }));

const TOO_MANY = trKey('Muitas buscas de música agora. Tente de novo em instantes.');
const openverseFetch = async (url) => {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    // idioma-ok: nome técnico do pedido, não aparece para ninguém
    const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'Fourux/1.0 (https://fourux.com)' }, signal: ctrl.signal });
    if (res.status === 429) throw new ValidationError(TOO_MANY);
    if (!res.ok) throw new ValidationError(tr('A busca de músicas está fora do ar agora. Use a biblioteca do culto.'));
    return await res.json();
  } catch (error) {
    if (error instanceof ValidationError) throw error;
    throw new ValidationError(tr('A busca de músicas está fora do ar agora. Use a biblioteca do culto.'));
  } finally {
    clearTimeout(timer);
  }
};

// Gravados em português no story; mostrados no idioma de quem lê
const NO_TITLE = trKey('Sem título');
const NO_ARTIST = trKey('Artista desconhecido');
const SOMEONE = trKey('Alguém');
const shown = (text, known) => (text === known ? trData(text) : text);

// Só o que pode tocar: licença cc0/by, do Jamendo, com arquivo de áudio em https
const fromOpenverse = (r) => {
  const license = String(r?.license || '').toLowerCase();
  if (!r?.id || !FREE_LICENSES.includes(license) || r.source !== 'jamendo' || !/^https:\/\//.test(r.url || '')) return null;
  return {
    id: r.id,
    title: String(r.title || NO_TITLE).slice(0, 120),
    artist: String(r.creator || NO_ARTIST).slice(0, 120),
    url: r.url,
    license,
    licenseUrl: r.license_url || null,
    sourceUrl: r.foreign_landing_url || null,
    duration: r.duration ? Math.round(r.duration / 1000) : null,
    source: 'openverse',
  };
};

/** Busca no Openverse (guardada por 1 hora para respeitar o limite de uso sem chave). */
const findMusic = async (q) => {
  const term = String(q || '').trim().slice(0, 60);
  if (term.length < 2) return [];
  const key = term.toLowerCase();
  const hit = searchCache.get(key);
  if (hit && Date.now() - hit.at < SEARCH_TTL) return hit.items;
  const params = new URLSearchParams({ q: term, license: FREE_LICENSES.join(','), source: 'jamendo', category: 'music', page_size: '20', mature: 'false' });
  const data = await openverseFetch(`${OPENVERSE}?${params}`);
  const items = (data?.results || []).map(fromOpenverse).filter(Boolean);
  searchCache.set(key, { at: Date.now(), items });
  if (searchCache.size > 300) searchCache.delete(searchCache.keys().next().value);
  return items;
};

/** O resultado da busca para quem lê. */
const searchMusic = async (q) => (await findMusic(q)).map((m) => ({ ...m, title: shown(m.title, NO_TITLE), artist: shown(m.artist, NO_ARTIST) }));

// Louvor livre para uso comercial quase não existe no Jamendo: a busca sugere palavras que trazem músicas
const SUGGESTIONS = ['piano', 'acoustic', 'ambient', 'peaceful', 'inspirational', 'guitar', 'calm', 'hope'];
/** Só as sugestões que hoje têm músicas livres (cada palavra fica guardada 1 hora, então custa pouco). */
const musicSuggestions = async () => {
  const out = [];
  for (const term of SUGGESTIONS) {
    try {
      if ((await searchMusic(term)).length) out.push(term);
    } catch (error) {
      if (error.message === trData(TOO_MANY)) break;
    }
  }
  return out;
};

/** Confere a música no servidor (nunca confia no que o celular mandou). */
const resolveMusic = async ({ musicSource, musicId } = {}) => {
  if (!musicSource && !musicId) return null;
  if (musicSource === 'biblioteca') {
    const m = LIBRARY.find((x) => x.id === musicId);
    if (!m) throw new ValidationError(tr('Música não encontrada na biblioteca'));
    return { musicSource, musicId: m.id, musicTitle: m.title, musicArtist: m.artist, musicUrl: m.file, musicLicense: 'pixabay', musicLicenseUrl: 'https://pixabay.com/service/license-summary/', musicSourceUrl: null };
  }
  if (musicSource === 'openverse') {
    if (!/^[0-9a-f-]{36}$/i.test(String(musicId || ''))) throw new ValidationError(tr('Música inválida'));
    const m = fromOpenverse(await openverseFetch(`${OPENVERSE}${musicId}/`));
    if (!m) throw new ValidationError(tr('Essa música não tem uma licença que permite usar no story'));
    return { musicSource, musicId: m.id, musicTitle: m.title, musicArtist: m.artist, musicUrl: m.url, musicLicense: m.license, musicLicenseUrl: m.licenseUrl, musicSourceUrl: m.sourceUrl };
  }
  throw new ValidationError(tr('Música inválida'));
};

// A biblioteca tem o título também em inglês; em português vale o que ficou gravado
const libraryTitle = (s) => {
  if (currentLang() !== 'en') return null;
  const track = s.musicSource === 'biblioteca' && LIBRARY.find((m) => m.file === s.musicUrl);
  return track ? trackTitle(track) : null;
};
const musicOf = (s) => (s.musicUrl ? {
  title: libraryTitle(s) || shown(s.musicTitle, NO_TITLE), artist: shown(s.musicArtist, NO_ARTIST), url: s.musicUrl, source: s.musicSource,
  license: s.musicLicense, licenseUrl: s.musicLicenseUrl, sourceUrl: s.musicSourceUrl,
} : null);

const canPost = (user) => !!user?.churchId && POSTER_ROLES.includes(user.role) && (!user.status || user.status === 'active');

const uploadIdOf = (url) => String(url || '').match(/\/uploads\/([A-Za-z0-9_-]+)$/)?.[1] || null;

/** Apaga a foto guardada no banco (nunca faz falhar o pedido). */
const dropImage = async (url) => {
  const id = uploadIdOf(url);
  if (!id) return;
  try {
    await prisma().upload.deleteMany({ where: { id } });
  } catch (error) {
    console.error('Não foi possível apagar a foto do story:', error.message);
  }
};

const blockedIds = async (userId) => (await prisma().blockedUser.findMany({ where: { blockerId: userId }, select: { blockedId: true } })).map((b) => b.blockedId);

/** A barra do feed: os stories vivos da comunidade, um grupo por pessoa (o meu primeiro, depois os não vistos). */
const list = async (user, now = new Date()) => {
  const churchId = requireChurch(user);
  const hidden = await blockedIds(user.id);
  const rows = await prisma().story.findMany({
    where: { churchId, expiresAt: { gt: now }, ...(hidden.length && { authorId: { notIn: hidden } }) },
    select: {
      id: true, imageUrl: true, text: true, bg: true, createdAt: true, expiresAt: true, authorId: true,
      musicSource: true, musicTitle: true, musicArtist: true, musicUrl: true, musicLicense: true, musicLicenseUrl: true, musicSourceUrl: true,
      author: { select: PERSON },
      sharedFromName: true, sharedFromUserId: true,
      tags: tags.TAGS_INCLUDE,
      views: { where: { userId: user.id }, select: { userId: true } },
      reactions: { where: { userId: user.id }, select: { type: true } },
      _count: { select: { views: true, comments: true, reactions: true } },
    },
    orderBy: { createdAt: 'asc' },
  });
  const groups = new Map();
  rows.forEach((s) => {
    if (!groups.has(s.authorId)) groups.set(s.authorId, { author: s.author, items: [] });
    const mine = s.authorId === user.id;
    groups.get(s.authorId).items.push({
      id: s.id, imageUrl: s.imageUrl, text: s.text, bg: s.bg, createdAt: s.createdAt, expiresAt: s.expiresAt,
      music: musicOf(s),
      seen: mine || s.views.length > 0,
      myReactions: s.reactions.map((r) => r.type),
      comments: s._count.comments,
      sharedFrom: s.sharedFromName ? { id: s.sharedFromUserId, name: shown(s.sharedFromName, SOMEONE) } : null,
      tags: tags.formatTags(s.tags),
      ...(mine && { views: s._count.views, reactions: s._count.reactions }),
    });
  });
  const latest = (g) => new Date(g.items[g.items.length - 1].createdAt).getTime();
  return [...groups.values()]
    .map((g) => ({ ...g, mine: g.author.id === user.id, allSeen: g.items.every((i) => i.seen) }))
    .sort((a, b) => (b.mine - a.mine) || (a.allSeen - b.allSeen) || (latest(b) - latest(a)));
};

/** Novo story: foto (já guardada pelo envio de imagens) e/ou texto. */
const create = async (user, { text, bg, musicSource, musicId, tags: tagIds } = {}, imageUrl = null, now = new Date()) => {
  try {
    const churchId = requireChurch(user);
    if (!canPost(user)) throw new ForbiddenError(tr('Os stories são para os jovens da comunidade'));
    const clean = String(text || '').replace(/\s+\n/g, '\n').trim();
    if (!imageUrl && !clean) throw new ValidationError(tr('Escolha uma foto ou escreva um texto'));
    if (clean.length > MAX_TEXT) throw new ValidationError(tr('O texto pode ter no máximo {0} caracteres', MAX_TEXT));
    const active = await prisma().story.count({ where: { authorId: user.id, expiresAt: { gt: now } } });
    if (active >= MAX_ACTIVE) throw new ValidationError(tr('Você já tem {0} stories no ar. Espere algum sair.', MAX_ACTIVE));
    const music = await resolveMusic({ musicSource, musicId });
    const created = await prisma().story.create({
      data: {
        churchId,
        authorId: user.id,
        imageUrl: imageUrl || null,
        text: clean || null,
        bg: imageUrl ? null : (BACKGROUNDS.includes(bg) ? bg : BACKGROUNDS[0]),
        expiresAt: new Date(now.getTime() + HOURS * 3600 * 1000),
        ...(music || {}),
      },
      select: {
        id: true, imageUrl: true, text: true, bg: true, createdAt: true, expiresAt: true,
        musicSource: true, musicTitle: true, musicArtist: true, musicUrl: true, musicLicense: true, musicLicenseUrl: true, musicSourceUrl: true,
      },
    });
    const { musicSource: _s, musicTitle: _t, musicArtist: _a, musicUrl: _u, musicLicense: _l, musicLicenseUrl: _lu, musicSourceUrl: _su, ...story } = created;
    const got = await points.award({ userId: user.id, action: 'story', refId: created.id, now });
    // Marcar pessoas no story: cada uma recebe aviso e pode repostar
    const made = tagIds ? await tags.tagOn(user, 'story', created.id, tagIds, { label: clean }) : [];
    return { ...story, music: musicOf(created), tags: made.map((t) => ({ id: t.id, userId: t.userId, name: t.name })), points: got?.points || 0 };
  } catch (error) {
    // Story recusado: a foto que já tinha sido guardada não fica perdida no banco
    if (imageUrl) await dropImage(imageUrl);
    throw error;
  }
};

const findLive = async (user, id, now = new Date()) => {
  const churchId = requireChurch(user);
  const story = await prisma().story.findFirst({
    where: { id: String(id), churchId, expiresAt: { gt: now } },
    select: { id: true, authorId: true, imageUrl: true },
  });
  if (!story) throw new NotFoundError(tr('Este story já saiu do ar'));
  return story;
};

/** Marca como visto (quem postou não conta como visualização). */
const view = async (user, id, now = new Date()) => {
  const story = await findLive(user, id, now);
  if (story.authorId === user.id) return { seen: true };
  try {
    await prisma().storyView.create({ data: { storyId: story.id, userId: user.id } });
  } catch (error) {
    if (error?.code !== 'P2002') throw error;
  }
  return { seen: true };
};

/** Quem viu: só para quem postou. */
const viewers = async (user, id, now = new Date()) => {
  const story = await findLive(user, id, now);
  if (story.authorId !== user.id) throw new ForbiddenError(tr('Só quem postou vê quem viu'));
  const [rows, reacts] = await Promise.all([
    prisma().storyView.findMany({
      where: { storyId: story.id },
      select: { viewedAt: true, user: { select: PERSON } },
      orderBy: { viewedAt: 'desc' },
    }),
    prisma().storyReaction.findMany({ where: { storyId: story.id }, select: { userId: true, type: true, createdAt: true, user: { select: PERSON } } }),
  ]);
  const byUser = new Map();
  reacts.forEach((r) => byUser.set(r.userId, [...(byUser.get(r.userId) || []), r.type]));
  const people = rows.filter((r) => r.user).map((r) => ({ ...r.user, viewedAt: r.viewedAt, reactions: byUser.get(r.user.id) || [] }));
  // Reagiu mas a visualização não ficou registrada: entra na lista do mesmo jeito
  reacts.forEach((r) => {
    if (r.user && !people.some((p) => p.id === r.userId)) people.push({ ...r.user, viewedAt: r.createdAt, reactions: byUser.get(r.userId) || [] });
  });
  // Quem reagiu aparece primeiro
  return people.sort((a, b) => (b.reactions.length > 0) - (a.reactions.length > 0));
};

/** Apagar: quem postou ou a liderança da comunidade. */
const remove = async (user, id, now = new Date()) => {
  const story = await findLive(user, id, now);
  if (story.authorId !== user.id) {
    const church = await prisma().church.findUnique({ where: { id: user.churchId }, select: { id: true, leaderID: true } });
    if (!church || !canManageChurch(user, church)) throw new ForbiddenError(tr('Só quem postou ou a liderança pode apagar'));
  }
  await prisma().story.deleteMany({ where: { id: story.id } });
  await dropImage(story.imageUrl);
  // Quem postou apagou: os pontos do story saem (o story que sai sozinho em 24 horas continua valendo)
  await points.revoke({ userId: story.authorId, action: 'story', refId: story.id });
  // Os reposts deste story saem junto (quem postou decidiu tirar do ar)
  const reposts = await prisma().story.findMany({ where: { sharedFromStoryId: story.id }, select: { id: true, imageUrl: true, authorId: true } });
  if (reposts.length) {
    await prisma().story.deleteMany({ where: { id: { in: reposts.map((r) => r.id) } } });
    for (const r of reposts) {
      await dropImage(r.imageUrl);
      await points.revoke({ userId: r.authorId, action: 'story', refId: r.id });
    }
  }
  return { removed: true };
};

/* ─── Curtir, reagir, comentar e repostar ───────────────────── */
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || tr('Alguém');

/** Curtir (❤️) ou reagir. A primeira reação de cada pessoa avisa quem postou e dá 1 ponto (como curtir no feed). */
const react = async (user, id, type, now = new Date()) => {
  if (!REACTIONS.includes(type)) throw new ValidationError(tr('Reação inválida'));
  const story = await findLive(user, id, now);
  if (story.authorId === user.id) throw new ValidationError(tr('Você não pode reagir ao seu próprio story'));
  const before = await prisma().storyReaction.count({ where: { storyId: story.id, userId: user.id } });
  try {
    await prisma().storyReaction.create({ data: { storyId: story.id, userId: user.id, type } });
  } catch (error) {
    if (error?.code !== 'P2002') throw error;
  }
  if (before === 0) {
    await points.award({ userId: user.id, action: 'curtida', refId: `story:${story.id}`, now });
    await notifyUser(story.authorId, perLang(() => ({
      type: 'story', title: tr('{0} reagiu {1} ao seu story', user.name, REACTION_EMOJI[type]), body: tr('Veja quem reagiu em "Visto por"'), linkId: story.id, linkType: 'story',
    })));
  }
  return { reacted: true, type };
};

const unreact = async (user, id, type, now = new Date()) => {
  if (!REACTIONS.includes(type)) throw new ValidationError(tr('Reação inválida'));
  const story = await findLive(user, id, now);
  await prisma().storyReaction.deleteMany({ where: { storyId: story.id, userId: user.id, type } });
  return { removed: true };
};

const canDeleteComment = async (user, comment, story) => {
  if (comment.userId === user.id || story.authorId === user.id) return true;
  const church = await prisma().church.findUnique({ where: { id: user.churchId }, select: { id: true, leaderID: true } });
  return !!church && canManageChurch(user, church);
};

/** Comentários abertos: quem vê o story lê. Somem junto com ele. */
const comments = async (user, id, now = new Date()) => {
  const story = await findLive(user, id, now);
  const hidden = await blockedIds(user.id);
  const rows = await prisma().storyComment.findMany({
    where: { storyId: story.id, ...(hidden.length && { userId: { notIn: hidden } }) },
    select: { id: true, text: true, createdAt: true, userId: true, user: { select: PERSON } },
    orderBy: { createdAt: 'asc' },
    take: 200,
  });
  const manager = await canDeleteComment(user, { userId: null }, story);
  return rows.filter((c) => c.user).map((c) => ({ id: c.id, text: c.text, createdAt: c.createdAt, user: c.user, canDelete: manager || c.userId === user.id }));
};

const comment = async (user, id, text, now = new Date()) => {
  const typed = String(text || '').replace(/\s+/g, ' ').trim();
  if (!typed) throw new ValidationError(tr('Escreva o comentário'));
  if (plainText(typed).length > MAX_COMMENT || typed.length > MAX_COMMENT * 3) throw new ValidationError(tr('O comentário pode ter no máximo {0} caracteres', MAX_COMMENT));
  const story = await findLive(user, id, now);
  if (!canPost(user)) throw new ForbiddenError(tr('Os comentários são para os jovens da comunidade'));
  // @menções: só gente da comunidade (as outras viram texto simples)
  const mention = await tags.prepareMentions(user, typed);
  const clean = mention.text;
  const created = await prisma().storyComment.create({
    data: { storyId: story.id, userId: user.id, text: clean },
    select: { id: true, text: true, createdAt: true, user: { select: PERSON } },
  });
  if (story.authorId !== user.id) {
    await points.award({ userId: user.id, action: 'comentario', refId: `story-comment:${created.id}`, now });
    await notifyUser(story.authorId, perLang(() => ({
      type: 'story', title: tr('{0} comentou no seu story', user.name), body: plainText(clean).slice(0, 120), linkId: story.id, linkType: 'story', friend: user,
    })));
  }
  await tags.notifyMentions(user, mention.ids, { skip: [story.authorId], text: clean, linkId: story.id, linkType: 'story', where: trKey('num story') });
  return { ...created, canDelete: true };
};

const removeComment = async (user, commentId) => {
  const c = await prisma().storyComment.findUnique({ where: { id: String(commentId) }, select: { id: true, userId: true, story: { select: { authorId: true, churchId: true } } } });
  if (!c || c.story.churchId !== user.churchId) throw new NotFoundError(tr('Comentário não encontrado'));
  if (!(await canDeleteComment(user, c, c.story))) throw new ForbiddenError(tr('Só quem comentou, quem postou ou a liderança pode apagar'));
  await prisma().storyComment.deleteMany({ where: { id: c.id } });
  await points.revoke({ userId: c.userId, action: 'comentario', refId: `story-comment:${c.id}` });
  return { removed: true };
};

/** Repostar o story de alguém no meu story (com o nome de quem postou). A foto é copiada: cada story some no seu tempo. */
const repost = async (user, id, now = new Date()) => {
  if (!canPost(user)) throw new ForbiddenError(tr('Os stories são para os jovens da comunidade'));
  const found = await findLive(user, id, now);
  const story = await prisma().story.findUnique({
    where: { id: found.id },
    select: {
      id: true, authorId: true, imageUrl: true, text: true, bg: true, sharedFromStoryId: true, sharedFromUserId: true, sharedFromName: true,
      musicSource: true, musicId: true, musicTitle: true, musicArtist: true, musicUrl: true, musicLicense: true, musicLicenseUrl: true, musicSourceUrl: true,
      author: { select: { name: true } },
    },
  });
  if (story.authorId === user.id) throw new ValidationError(tr('Este story já é seu'));
  // Repost de um repost: o crédito continua sendo de quem postou primeiro
  const original = story.sharedFromStoryId
    ? { storyId: story.sharedFromStoryId, userId: story.sharedFromUserId, name: story.sharedFromName }
    : { storyId: story.id, userId: story.authorId, name: story.author?.name || SOMEONE };
  if (original.userId === user.id) throw new ValidationError(tr('Este story já é seu'));
  const already = await prisma().story.count({ where: { authorId: user.id, sharedFromStoryId: original.storyId, expiresAt: { gt: now } } });
  if (already) throw new ValidationError(tr('Você já repostou este story'));
  const active = await prisma().story.count({ where: { authorId: user.id, expiresAt: { gt: now } } });
  if (active >= MAX_ACTIVE) throw new ValidationError(tr('Você já tem {0} stories no ar. Espere algum sair.', MAX_ACTIVE));

  let imageUrl = null;
  const uploadId = uploadIdOf(story.imageUrl);
  if (uploadId) {
    const file = await prisma().upload.findUnique({ where: { id: uploadId } });
    if (!file) throw new NotFoundError(tr('A foto deste story já saiu do ar'));
    const copy = await prisma().upload.create({ data: { mimeType: file.mimeType, size: file.size, width: file.width, height: file.height, data: file.data, userId: user.id } });
    imageUrl = `/uploads/${copy.id}`;
  }
  const created = await prisma().story.create({
    data: {
      churchId: user.churchId, authorId: user.id, imageUrl, text: story.text, bg: story.bg,
      expiresAt: new Date(now.getTime() + HOURS * 3600 * 1000),
      sharedFromStoryId: original.storyId, sharedFromUserId: original.userId, sharedFromName: original.name,
      musicSource: story.musicSource, musicId: story.musicId, musicTitle: story.musicTitle, musicArtist: story.musicArtist, musicUrl: story.musicUrl,
      musicLicense: story.musicLicense, musicLicenseUrl: story.musicLicenseUrl, musicSourceUrl: story.musicSourceUrl,
    },
    select: { id: true },
  });
  const got = await points.award({ userId: user.id, action: 'story', refId: created.id, now });
  if (original.userId) {
    await notifyUser(original.userId, perLang(() => ({
      type: 'story', title: tr('{0} repostou o seu story', firstName(user.name)), body: tr('Ele aparece no story dela(e), com o seu nome'), linkId: created.id, linkType: 'story',
    })));
  }
  return { id: created.id, points: got?.points || 0 };
};

/** Passadas 24 horas: apaga os stories e as fotos deles. */
const cleanup = async (now = new Date()) => {
  const old = await prisma().story.findMany({ where: { expiresAt: { lte: now } }, select: { id: true, imageUrl: true }, take: 500 });
  if (!old.length) return 0;
  await prisma().story.deleteMany({ where: { id: { in: old.map((s) => s.id) } } });
  const uploads = old.map((s) => uploadIdOf(s.imageUrl)).filter(Boolean);
  if (uploads.length) await prisma().upload.deleteMany({ where: { id: { in: uploads } } });
  return old.length;
};

let timer = null;
const startScheduler = () => {
  if (timer || process.env.NODE_ENV === 'test') return;
  const tick = () => cleanup().catch((error) => console.error('Stories: falha ao apagar os antigos:', error.message));
  timer = setInterval(tick, 15 * 60 * 1000);
  timer.unref?.();
  setTimeout(tick, 60 * 1000).unref?.();
};

module.exports = { HOURS, MAX_TEXT, MAX_ACTIVE, BACKGROUNDS, REACTIONS, canPost, uploadIdOf, list, create, view, viewers, remove, cleanup, react, unreact, comments, comment, removeComment, repost, startScheduler, musicLibrary, searchMusic, musicSuggestions, resolveMusic };
