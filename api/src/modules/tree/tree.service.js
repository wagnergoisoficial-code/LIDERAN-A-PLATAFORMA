// Árvore da Mocidade: quem trouxe quem para a igreja.
// - Raiz: quem te trouxe (confirmado). Frutos: quem você trouxe. Os frutos dos seus frutos são galhos.
// - Pelo link pessoal, o fruto nasce na hora em que a pessoa cria a conta. Escolhendo no app,
//   só depois do "Sim" de quem trouxe. "Não" não aparece para ninguém e a pessoa escolhe de novo.
// - O fruto fica dourado quando a pessoa vem ao culto (check-in ou chamada da secretaria).
// - Pontos só para fruto dourado (conta falsa não vai ao culto). Os marcos contam frutos dourados.
// - Conta repetida (mesmo aparelho ou mesmo e-mail) não vira fruto: fica barrada até a liderança liberar.
// - Quem sai da igreja ou apaga a conta vira "um fruto": o nome some e a contagem fica.
const crypto = require('crypto');
const { getPrismaClient } = require('../../config/database');
const { requireChurch, canManageChurch } = require('../../shared/utils/church.util');
const { ValidationError, ForbiddenError, NotFoundError } = require('../../shared/errors/AppError');
const points = require('../points/points.service');
const { notifyUser } = require('../../shared/utils/notifier');
const { perLang, tr, trData, trKey } = require('../../shared/i18n');

const prisma = () => getPrismaClient();

const LEVELS = [
  { key: 'semente', name: trKey('Semente'), min: 0 },
  { key: 'broto', name: trKey('Broto'), min: 1 },
  { key: 'jovem', name: trKey('Árvore jovem'), min: 3 },
  { key: 'frutifera', name: trKey('Árvore frutífera'), min: 5 },
  { key: 'grande', name: trKey('Árvore grande'), min: 10 },
  { key: 'floresta', name: trKey('Floresta'), min: 25 },
];
const MILESTONES = [
  { count: 1, action: 'fruto_1', seal: trKey('Primeiro fruto') },
  { count: 5, action: 'fruto_5', seal: trKey('5 frutos dourados') },
  { count: 10, action: 'fruto_10', seal: trKey('10 frutos dourados') },
];
const ORIGINS = ['pessoa', 'sozinho', 'familia', 'outra'];
const ORIGIN_LABELS = { sozinho: trKey('Veio sozinho(a)'), familia: trKey('Veio com a família'), outra: trKey('Outra pessoa trouxe') };
const PERSON = { id: true, name: true, gender: true, profileImage: true, status: true, churchId: true, role: true };
// Quem aparece na árvore (responsáveis e o administrador da plataforma ficam de fora)
const YOUTH_ROLES = ['member', 'leader'];

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || tr('Alguém');
const broughtTitle = (gender, name) => (gender === 'feminino' ? tr('Você trouxe a {0}?', name)
  : gender === 'masculino' ? tr('Você trouxe o {0}?', name) : tr('Você trouxe o(a) {0}?', name));
const person = (u) => (u ? { id: u.id, name: u.name, gender: u.gender || null, profileImage: u.profileImage || null } : null);

const levelOf = (count) => {
  let i = 0;
  LEVELS.forEach((l, idx) => { if (count >= l.min) i = idx; });
  const next = LEVELS[i + 1] || null;
  return { key: LEVELS[i].key, name: trData(LEVELS[i].name), next: next ? { name: trData(next.name), missing: next.min - count } : null };
};

// Busca sem acentos e sem maiúsculas ("joao" encontra "João")
const plain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Mesmo e-mail disfarçado: maiúsculas, "+algo" e, no Gmail, os pontinhos
const emailKey = (email) => {
  const [user = '', domain = ''] = String(email || '').toLowerCase().trim().split('@');
  let local = user.split('+')[0];
  const d = domain === 'googlemail.com' ? 'gmail.com' : domain;
  if (d === 'gmail.com') local = local.replace(/\./g, '');
  return `${local}@${d}`;
};

const DEVICE = /^[A-Za-z0-9_-]{8,64}$/;
/** Guarda a marca do aparelho (gerada no navegador). Nunca faz falhar o pedido. */
const rememberDevice = async (userId, deviceId) => {
  if (!userId || !DEVICE.test(String(deviceId || ''))) return;
  try {
    await prisma().userDevice.create({ data: { userId, deviceId: String(deviceId) } });
  } catch (error) {
    if (error?.code !== 'P2002') console.error('Não foi possível guardar o aparelho:', error.message);
  }
};

/** Conta repetida? Mesmo aparelho de outra conta da comunidade (inclui quem convidou) ou mesmo e-mail. */
const repeatedReason = async (child, churchId) => {
  const mine = (await prisma().userDevice.findMany({ where: { userId: child.id }, select: { deviceId: true } })).map((d) => d.deviceId);
  if (mine.length) {
    const shared = await prisma().userDevice.findFirst({
      where: { deviceId: { in: mine }, userId: { not: child.id }, user: { churchId } },
      select: { id: true },
    });
    if (shared) return trKey('mesmo aparelho de outra conta');
  }
  const key = emailKey(child.email);
  const others = await prisma().user.findMany({ where: { churchId, id: { not: child.id } }, select: { email: true } });
  if (others.some((o) => emailKey(o.email) === key)) return trKey('mesmo e-mail de outra conta');
  return null;
};

/** Link pessoal: o link de convite da comunidade com a marca de quem convida. */
const invitePath = async (user) => {
  if (!user?.churchId || !YOUTH_ROLES.includes(user.role)) return null;
  const church = await prisma().church.findUnique({ where: { id: user.churchId }, select: { id: true, inviteCode: true } });
  if (!church) return null;
  let code = church.inviteCode;
  if (!code) {
    // Comunidades antigas recebem o código na primeira vez (mesmo formato do convite da liderança)
    code = crypto.randomBytes(9).toString('base64url');
    await prisma().church.update({ where: { id: church.id }, data: { inviteCode: code } });
  }
  return `/convite/${code}?por=${encodeURIComponent(user.id)}`;
};

/** Ligações confirmadas da comunidade, com as pessoas (para desenhar e contar). */
const confirmedLinks = (churchId) => prisma().treeLink.findMany({
  where: { churchId, status: 'confirmed' },
  select: { id: true, parentId: true, childId: true, goldenAt: true, confirmedAt: true, child: { select: PERSON } },
  orderBy: { confirmedAt: 'asc' },
});

// Menor à espera dos pais ainda não aparece nem conta
const counted = (link) => !link.child || link.child.status !== 'pending_authorization';
// Saiu da igreja ou apagou a conta: vira "um fruto"
const gone = (link, churchId) => !link.child || link.child.churchId !== churchId;

const childrenMap = (links) => {
  const map = new Map();
  links.filter(counted).forEach((l) => {
    if (!l.parentId) return;
    if (!map.has(l.parentId)) map.set(l.parentId, []);
    map.get(l.parentId).push(l);
  });
  return map;
};

/** Quantas pessoas a árvore alcançou (todas as gerações). */
const reachOf = (userId, kids) => {
  let total = 0;
  const seen = new Set([userId]);
  const queue = [userId];
  while (queue.length) {
    const id = queue.shift();
    (kids.get(id) || []).forEach((l) => {
      total += 1;
      if (l.childId && !seen.has(l.childId)) { seen.add(l.childId); queue.push(l.childId); }
    });
  }
  return total;
};

/** Ancestrais de alguém (para ninguém escolher como raiz um fruto seu). */
const ancestorsOf = async (userId, churchId) => {
  const links = await prisma().treeLink.findMany({ where: { churchId, status: { in: ['confirmed', 'pending'] } }, select: { childId: true, parentId: true } });
  const parentOf = new Map(links.filter((l) => l.childId).map((l) => [l.childId, l.parentId]));
  const out = new Set();
  let cur = parentOf.get(userId);
  while (cur && !out.has(cur)) { out.add(cur); cur = parentOf.get(cur); }
  return out;
};

const fruitView = (link, churchId, kids) => {
  if (gone(link, churchId)) return { id: link.id, gone: true, golden: false, children: [], more: 0 };
  const sub = (kids.get(link.childId) || []);
  return {
    id: link.id,
    gone: false,
    golden: !!link.goldenAt,
    person: person(link.child),
    children: sub.slice(0, 3).map((s) => (gone(s, churchId)
      ? { id: s.id, gone: true, golden: false }
      : { id: s.id, gone: false, golden: !!s.goldenAt, person: person(s.child) })),
    more: Math.max(0, sub.length - 3),
  };
};

/* ─── O que o jovem vê ─────────────────────────────────────── */

/** Cartão do feed e página /arvore: pedidos para confirmar, a minha raiz e o meu link. */
const state = async (user, deviceId = null) => {
  const churchId = requireChurch(user);
  await rememberDevice(user.id, deviceId);
  const me = await prisma().user.findUnique({ where: { id: user.id }, select: { id: true, treeOrigin: true, role: true, churchId: true } });
  const [mine, requests] = await Promise.all([
    prisma().treeLink.findFirst({
      where: { childId: user.id, churchId, status: { in: ['pending', 'confirmed'] } },
      select: { id: true, status: true, parent: { select: PERSON } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma().treeLink.findMany({
      where: { parentId: user.id, churchId, status: 'pending' },
      select: { id: true, child: { select: PERSON } },
      orderBy: { createdAt: 'asc' },
    }),
  ]);
  const youth = YOUTH_ROLES.includes(me?.role);
  return {
    origin: me?.treeOrigin || null,
    asks: youth && !me?.treeOrigin,
    root: mine ? { linkId: mine.id, status: mine.status, person: mine.parent?.churchId === churchId ? person(mine.parent) : null } : null,
    requests: requests.filter((r) => r.child && r.child.churchId === churchId && r.child.status === 'active')
      .map((r) => ({ id: r.id, person: person(r.child) })),
    invite: youth ? await invitePath({ ...user, role: me.role }) : null,
  };
};

/** Bloco da árvore no perfil (de quem for da mesma comunidade). */
const profile = async (viewer, userId) => {
  const churchId = requireChurch(viewer);
  const target = await prisma().user.findUnique({ where: { id: String(userId) }, select: { ...PERSON, treeOrigin: true } });
  if (!target || target.churchId !== churchId || !YOUTH_ROLES.includes(target.role)) throw new NotFoundError(tr('Pessoa não encontrada'));
  const links = await confirmedLinks(churchId);
  const kids = childrenMap(links);
  const fruits = (kids.get(target.id) || []);
  const goldens = fruits.filter((f) => f.goldenAt).length;
  const rootLink = await prisma().treeLink.findFirst({
    where: { childId: target.id, churchId, status: { in: viewer.id === target.id ? ['pending', 'confirmed'] : ['confirmed'] } },
    select: { status: true, parent: { select: PERSON } },
    orderBy: { createdAt: 'desc' },
  });
  const own = viewer.id === target.id;
  let root = null;
  if (rootLink?.status === 'confirmed' && rootLink.parent?.churchId === churchId) root = { type: 'pessoa', person: person(rootLink.parent) };
  else if (rootLink?.status === 'pending' && own) root = { type: 'pendente', person: person(rootLink.parent) };
  else if (ORIGIN_LABELS[target.treeOrigin]) root = { type: target.treeOrigin, label: trData(ORIGIN_LABELS[target.treeOrigin]) };
  return {
    person: person(target),
    own,
    asks: own && !target.treeOrigin,
    root,
    fruits: fruits.map((f) => fruitView(f, churchId, kids)),
    total: fruits.length,
    golden: goldens,
    reach: reachOf(target.id, kids),
    level: levelOf(fruits.length),
    seals: MILESTONES.filter((m) => goldens >= m.count).map((m) => trData(m.seal)),
    invite: own ? await invitePath(viewer) : null,
  };
};

/** Busca de jovens da comunidade para "Quem te trouxe?" (só dentro do app, nunca na página pública). */
const people = async (user, q) => {
  const churchId = requireChurch(user);
  const term = plain(q);
  if (term.length < 2) return [];
  const members = await prisma().user.findMany({
    where: { churchId, status: 'active', role: { in: YOUTH_ROLES }, id: { not: user.id } },
    select: PERSON,
    orderBy: { name: 'asc' },
  });
  return members.filter((m) => plain(m.name).includes(term)).slice(0, 20).map(person);
};

/** Resposta a "Quem te trouxe?": uma pessoa (vai pedir o "Sim" dela) ou sozinho, família, outra pessoa. */
const choose = async (user, { type, userId } = {}, deviceId = null) => {
  const churchId = requireChurch(user);
  if (!ORIGINS.includes(type)) throw new ValidationError(tr('Escolha uma das opções'));
  const me = await prisma().user.findUnique({ where: { id: user.id }, select: { ...PERSON } });
  if (!YOUTH_ROLES.includes(me?.role)) throw new ForbiddenError(tr('A Árvore da Mocidade é para os jovens'));
  await rememberDevice(user.id, deviceId);
  const confirmed = await prisma().treeLink.findFirst({ where: { childId: user.id, churchId, status: 'confirmed' }, select: { id: true } });
  if (confirmed) throw new ValidationError(tr('Quem te trouxe já está confirmado na sua árvore'));

  let target = null;
  if (type === 'pessoa') {
    target = await prisma().user.findUnique({ where: { id: String(userId || '') }, select: PERSON });
    if (!target || target.id === user.id || target.churchId !== churchId || target.status !== 'active' || !YOUTH_ROLES.includes(target.role)) {
      throw new ValidationError(tr('Escolha alguém da mocidade'));
    }
    if ((await ancestorsOf(target.id, churchId)).has(user.id)) {
      throw new ValidationError(tr('{0} é um fruto da sua árvore', firstName(target.name)));
    }
  }

  // Troca de resposta: o pedido anterior deixa de valer
  await prisma().treeLink.updateMany({ where: { childId: user.id, churchId, status: 'pending' }, data: { status: 'cancelled' } });
  await prisma().user.update({ where: { id: user.id }, data: { treeOrigin: type } });
  if (!target) return { origin: type };

  const link = await prisma().treeLink.create({
    data: { source: 'choice', status: 'pending', churchId, childId: user.id, parentId: target.id },
  });
  await notifyUser(target.id, perLang(() => ({
    type: 'tree',
    title: broughtTitle(me.gender, firstName(me.name)),
    body: tr('Responda na sua Árvore da Mocidade'),
    linkId: link.id,
    linkType: 'tree',
    push: true,
    tag: `tree-${link.id}`,
  })));
  return { origin: type, pending: { linkId: link.id, person: person(target) } };
};

/** Quem foi escolhido responde: Sim (vira fruto) ou Não (não aparece para ninguém). */
const answer = async (user, linkId, yes) => {
  const churchId = requireChurch(user);
  const link = await prisma().treeLink.findFirst({
    where: { id: String(linkId), parentId: user.id, churchId, status: 'pending' },
    include: { child: { select: { ...PERSON, email: true, treeOrigin: true } } },
  });
  if (!link || !link.child) throw new NotFoundError(tr('Este pedido já não está à espera'));

  if (!yes) {
    await prisma().treeLink.update({ where: { id: link.id }, data: { status: 'rejected' } });
    // A pessoa volta a ver a pergunta, sem saber quem respondeu "Não"
    if (link.child.treeOrigin === 'pessoa') await prisma().user.update({ where: { id: link.child.id }, data: { treeOrigin: null } });
    return { confirmed: false };
  }

  const reason = await repeatedReason(link.child, churchId);
  if (reason) {
    await prisma().treeLink.update({ where: { id: link.id }, data: { status: 'blocked', blockReason: reason } });
    return { confirmed: false, blocked: true };
  }
  await prisma().treeLink.update({ where: { id: link.id }, data: { status: 'confirmed', confirmedAt: new Date() } });
  await notifyUser(link.child.id, perLang(() => ({
    type: 'tree',
    title: tr('{0} confirmou: foi quem te trouxe', firstName(user.name)),
    body: tr('Veja a sua Árvore da Mocidade'),
    linkId: link.id,
    linkType: 'tree',
  })));
  const golden = await onPresence(link.child.id);
  return { confirmed: true, golden: !!golden };
};

/** Conta criada pelo link pessoal: o fruto nasce na hora, sem confirmação. */
const onInviteSignup = async ({ childId, inviterId, deviceId }) => {
  try {
    await rememberDevice(childId, deviceId);
    if (!childId || !inviterId) return null;
    const child = await prisma().user.findUnique({ where: { id: childId }, select: { ...PERSON, email: true } });
    const inviter = await prisma().user.findUnique({ where: { id: String(inviterId) }, select: PERSON });
    if (!child?.churchId || !inviter || inviter.id === child.id || inviter.churchId !== child.churchId
      || inviter.status !== 'active' || !YOUTH_ROLES.includes(inviter.role)) return null;
    const reason = await repeatedReason(child, child.churchId);
    const link = await prisma().treeLink.create({
      data: {
        source: 'link',
        status: reason ? 'blocked' : 'confirmed',
        blockReason: reason,
        confirmedAt: reason ? null : new Date(),
        churchId: child.churchId,
        childId: child.id,
        parentId: inviter.id,
      },
    });
    await prisma().user.update({ where: { id: child.id }, data: { treeOrigin: 'pessoa' } });
    if (!reason) {
      await notifyUser(inviter.id, perLang(() => ({
        type: 'tree',
        title: tr('Nasceu um fruto na sua árvore 🌱'),
        body: tr('{0} criou a conta pelo seu convite', child.name),
        linkId: link.id,
        linkType: 'tree',
        push: true,
        tag: `tree-${link.id}`,
      })));
    }
    return link;
  } catch (error) {
    console.error('Não foi possível ligar o convite à Árvore da Mocidade:', error.message);
    return null;
  }
};

/**
 * A pessoa veio ao culto (check-in, chamada da secretaria ou confirmação depois da presença):
 * o fruto fica dourado, quem trouxe ganha os pontos e, no 1º, 5º e 10º dourado, o selo.
 */
const onPresence = async (childId) => {
  if (!childId || !prisma().treeLink) return null;
  try {
    const link = await prisma().treeLink.findFirst({
      where: { childId, status: 'confirmed', goldenAt: null },
      include: { child: { select: PERSON } },
    });
    if (!link?.child || link.child.status !== 'active' || link.child.churchId !== link.churchId || !link.parentId) return null;
    const came = await prisma().rollCallPresence.count({ where: { userId: childId, rollCall: { churchId: link.churchId } } });
    if (!came) return null;
    const { count } = await prisma().treeLink.updateMany({ where: { id: link.id, goldenAt: null }, data: { goldenAt: new Date() } });
    if (!count) return null;

    const got = await points.award({ userId: link.parentId, action: 'fruto_dourado', refId: link.id });
    const goldens = await prisma().treeLink.count({ where: { parentId: link.parentId, status: 'confirmed', goldenAt: { not: null } } });
    const mark = MILESTONES.find((m) => m.count === goldens);
    const extra = mark ? await points.award({ userId: link.parentId, action: mark.action, refId: `${link.parentId}:${mark.action}` }) : null;
    const total = (got?.points || 0) + (extra?.points || 0);
    await notifyUser(link.parentId, perLang(() => ({
      type: 'tree',
      title: tr('Fruto dourado! ✨'),
      body: tr('{0} veio ao culto.{1}{2}', firstName(link.child.name), total ? tr(' +{0} pontos.', total) : '', mark ? tr(' Selo: {0}.', trData(mark.seal)) : ''),
      linkId: link.id,
      linkType: 'tree',
      push: true,
      tag: `tree-${link.id}`,
    })));
    return { linkId: link.id, points: total, seal: trData(mark?.seal) || null };
  } catch (error) {
    console.error('Não foi possível dourar o fruto:', error.message);
    return null;
  }
};

/* ─── Liderança ────────────────────────────────────────────── */

const leaderChurch = async (user) => {
  const church = await prisma().church.findUnique({ where: { id: requireChurch(user) }, select: { id: true, leaderID: true } });
  if (!church || !canManageChurch(user, church)) throw new ForbiddenError(tr('A árvore da igreja é só para a liderança'));
  return church;
};

/** Árvore inteira, quem está sozinho, quem mais deu fruto no mês e os frutos barrados. */
const church = async (user, now = new Date()) => {
  const { id: churchId } = await leaderChurch(user);
  const [members, links, blocked] = await Promise.all([
    prisma().user.findMany({
      where: { churchId, role: { in: YOUTH_ROLES }, status: { not: 'pending_authorization' } },
      select: { ...PERSON, treeOrigin: true },
      orderBy: { name: 'asc' },
    }),
    confirmedLinks(churchId),
    prisma().treeLink.findMany({
      where: { churchId, status: 'blocked' },
      select: { id: true, blockReason: true, createdAt: true, child: { select: PERSON }, parent: { select: PERSON } },
      orderBy: { createdAt: 'desc' },
    }),
  ]);
  const kids = childrenMap(links);
  const hasRoot = new Set(links.filter((l) => l.childId && l.parentId).map((l) => l.childId));
  const byId = new Map(members.map((m) => [m.id, m]));

  const build = (userId, seen) => (kids.get(userId) || []).map((l) => {
    if (gone(l, churchId)) return { linkId: l.id, gone: true, golden: false, children: [] };
    if (seen.has(l.childId)) return { linkId: l.id, gone: false, golden: !!l.goldenAt, person: person(l.child), children: [] };
    const next = new Set(seen).add(l.childId);
    return { linkId: l.id, gone: false, golden: !!l.goldenAt, person: person(l.child), children: build(l.childId, next) };
  });
  const roots = members
    .filter((m) => !hasRoot.has(m.id) && (kids.get(m.id) || []).length)
    .map((m) => ({ person: person(m), total: (kids.get(m.id) || []).length, reach: reachOf(m.id, kids), children: build(m.id, new Set([m.id])) }))
    .sort((a, b) => b.reach - a.reach || a.person.name.localeCompare(b.person.name));

  const pendingChild = new Set((await prisma().treeLink.findMany({ where: { churchId, status: 'pending' }, select: { childId: true } })).map((l) => l.childId));
  const alone = members
    .filter((m) => !hasRoot.has(m.id) && !(kids.get(m.id) || []).length)
    .map((m) => ({
      person: person(m),
      answer: pendingChild.has(m.id) ? tr('Aguardando confirmação') : (trData(ORIGIN_LABELS[m.treeOrigin]) || (m.treeOrigin === 'pessoa' ? tr('Aguardando confirmação') : tr('Ainda não respondeu'))),
    }));

  const month = points.monthOf(now);
  const tally = new Map();
  links.filter(counted).forEach((l) => {
    if (!l.parentId || !l.confirmedAt || points.monthOf(new Date(l.confirmedAt)) !== month) return;
    const t = tally.get(l.parentId) || { fruits: 0, golden: 0 };
    t.fruits += 1;
    if (l.goldenAt) t.golden += 1;
    tally.set(l.parentId, t);
  });
  const top = [...tally.entries()]
    .filter(([id]) => byId.has(id))
    .map(([id, t]) => ({ person: person(byId.get(id)), ...t }))
    .sort((a, b) => b.fruits - a.fruits || b.golden - a.golden)
    .slice(0, 5);

  const all = links.filter(counted);
  return {
    month,
    totals: { fruits: all.length, golden: all.filter((l) => l.goldenAt).length, members: members.length, alone: alone.length },
    roots,
    alone,
    top,
    blocked: blocked.map((b) => ({ id: b.id, reason: trData(b.blockReason), child: person(b.child), parent: person(b.parent) })),
  };
};

/** A liderança tira um fruto falso: some da árvore e os pontos dele saem. */
const remove = async (user, linkId) => {
  const { id: churchId } = await leaderChurch(user);
  const link = await prisma().treeLink.findFirst({ where: { id: String(linkId), churchId, status: { in: ['confirmed', 'blocked', 'pending'] } } });
  if (!link) throw new NotFoundError(tr('Fruto não encontrado'));
  await prisma().treeLink.update({ where: { id: link.id }, data: { status: 'removed', removedById: user.id, removedAt: new Date() } });
  if (link.childId) await prisma().user.updateMany({ where: { id: link.childId, treeOrigin: 'pessoa' }, data: { treeOrigin: null } });
  if (link.parentId && link.goldenAt) {
    await points.revoke({ userId: link.parentId, action: 'fruto_dourado', refId: link.id });
    const goldens = await prisma().treeLink.count({ where: { parentId: link.parentId, status: 'confirmed', goldenAt: { not: null } } });
    for (const m of MILESTONES.filter((x) => x.count > goldens)) {
      await points.revoke({ userId: link.parentId, action: m.action, refId: `${link.parentId}:${m.action}` });
    }
  }
  return { removed: true };
};

/** A liderança libera um fruto barrado (ex.: o amigo criou a conta no celular de quem o trouxe). */
const release = async (user, linkId) => {
  const { id: churchId } = await leaderChurch(user);
  const link = await prisma().treeLink.findFirst({
    where: { id: String(linkId), churchId, status: 'blocked' },
    include: { child: { select: PERSON } },
  });
  if (!link) throw new NotFoundError(tr('Fruto não encontrado'));
  if (link.childId) {
    const other = await prisma().treeLink.findFirst({ where: { childId: link.childId, churchId, status: 'confirmed' }, select: { id: true } });
    if (other) throw new ValidationError(tr('Esta pessoa já tem quem a trouxe confirmado'));
  }
  await prisma().treeLink.update({ where: { id: link.id }, data: { status: 'confirmed', confirmedAt: new Date(), blockReason: null } });
  if (link.parentId && link.child) {
    await notifyUser(link.parentId, perLang(() => ({
      type: 'tree',
      title: tr('Nasceu um fruto na sua árvore 🌱'),
      body: tr('{0} entrou na sua árvore', link.child.name),
      linkId: link.id,
      linkType: 'tree',
      push: true,
      tag: `tree-${link.id}`,
    })));
  }
  await onPresence(link.childId);
  return { released: true };
};

module.exports = {
  LEVELS, MILESTONES, levelOf, emailKey, plain,
  rememberDevice, repeatedReason, invitePath,
  state, profile, people, choose, answer, onInviteSignup, onPresence,
  church, remove, release,
};
