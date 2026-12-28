const crypto = require('crypto');
const { getPrismaClient } = require('../../config/database');
const { isUploadUrl } = require('../../shared/utils/url.util');
const { ValidationError, NotFoundError, ForbiddenError } = require('../../shared/errors/AppError');
const { requireChurch, canManageChurch, hasCargo, CARGOS } = require('../../shared/utils/church.util');
const { isMinor } = require('../../shared/utils/minor.util');
const { notifyUser } = require('../../shared/utils/notifier');
const { attendanceScope } = require('../congregations/congregation.service');
const { campaignOf, claimDescription } = require('../treasury/treasury.service');
const points = require('../points/points.service');
const { perLang, tr } = require('../../shared/i18n');

// "Você agora é {cargo} de …"
const cargoName = (cargo) => ({
  secretario: tr('secretário(a)##você agora é'), tesoureiro: tr('tesoureiro(a)##você agora é'), regente: tr('regente##você agora é'),
  auxiliar: tr('auxiliar da secretaria##você agora é'), vice_lider: tr('vice-líder##você agora é'),
  vertice: tr('Vértice##você agora é'), ester: tr('Projeto Ester##você agora é'),
}[cargo]);
const FINANCE_KINDS = ['entrada', 'saida'];
const DOCUMENT_KINDS = ['ata', 'recomendacao', 'transferencia', 'batismo', 'ficha', 'outro'];
const MAX_CENTS = 1000000000;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DOCUMENT_SELECT = {
  id: true, kind: true, title: true, date: true, memberId: true, notes: true,
  mimeType: true, size: true, createdById: true, createdAt: true,
};

// Doações: moedas aceites e a configuração de quem ainda não configurou nada
const CURRENCIES = ['USD', 'BRL', 'MZN', 'EUR', 'AOA', 'CVE'];
const NO_DONATIONS = { currency: 'USD', message: null, methods: [] };

const ROLL_CALL_INCLUDE = { present: { select: { userId: true } } };
const formatRollCall = (r) => ({
  id: r.id, date: r.date, title: r.title, createdById: r.createdById,
  congregationId: r.congregationId || null, presentIds: r.present.map((p) => p.userId),
});

const prisma = () => getPrismaClient();

// Texto opcional (ou obrigatório) com limite de tamanho; label leva o artigo: "o título"
const text = (value, max, label, required = false) => {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (!clean) {
    if (required) throw new ValidationError(tr('Informe {0}', label));
    return null;
  }
  if (clean.length > max) {
    const noun = label.slice(label.indexOf(' ') + 1);
    throw new ValidationError(tr('{0}{1}: no máximo {2} caracteres', noun[0].toUpperCase(), noun.slice(1), max));
  }
  return clean;
};

const dateOf = (value, required = false) => {
  if (value === undefined || value === null || value === '') {
    if (required) throw new ValidationError(tr('Informe a data'));
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new ValidationError(tr('Data inválida'));
  return date;
};

const linkOf = (value) => {
  const link = text(value, 500, tr('o link'));
  if (!link) return null;
  let url;
  try {
    url = new URL(link);
  } catch {
    throw new ValidationError(tr('Link inválido'));
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new ValidationError(tr('O link deve começar por http:// ou https://'));
  return link;
};

// O painel trabalha sempre na comunidade ativa de quem o abre
const panelChurch = async (user, cargo) => {
  const church = await prisma().church.findUnique({ where: { id: requireChurch(user) } });
  if (!church) throw new NotFoundError(tr('Comunidade não encontrada'));
  if (!hasCargo(user, church, cargo)) throw new ForbiddenError(tr('Este painel é só para a liderança e para quem tem o cargo'));
  return church;
};

const memberOf = async (churchId, memberId) => {
  if (!memberId) return null;
  const member = await prisma().user.findFirst({ where: { id: String(memberId), churchId }, select: { id: true } });
  if (!member) throw new ValidationError(tr('Membro não encontrado nesta comunidade'));
  return member.id;
};

// Uma forma de doar: dados da conta, chave Pix (gera o QR com o valor) e/ou a imagem de um QR Code
const donationMethod = (m = {}) => {
  const method = {
    id: typeof m.id === 'string' && /^[\w-]{1,40}$/.test(m.id) ? m.id : crypto.randomUUID(),
    label: text(m.label, 60, tr('o nome da forma de doar'), true),
    details: text(m.details, 500, tr('os dados da conta')),
    pixKey: text(m.pixKey, 100, tr('a chave Pix')),
    pixName: text(m.pixName, 25, tr('o nome do recebedor')),
    pixCity: text(m.pixCity, 15, tr('a cidade')),
    qrUrl: m.qrUrl ? String(m.qrUrl) : null,
  };
  if (method.qrUrl && !isUploadUrl(method.qrUrl)) throw new ValidationError(tr('Imagem do QR Code inválida'));
  if (method.pixKey && (!method.pixName || !method.pixCity)) {
    throw new ValidationError(tr('Para gerar o QR Pix, indique o nome do recebedor e a cidade'));
  }
  if (!method.details && !method.pixKey && !method.qrUrl) {
    throw new ValidationError(tr('Indique os dados da conta, a chave Pix ou o QR Code de "{0}"', method.label));
  }
  return method;
};

const songData = (body) => ({
  title: text(body.title, 120, tr('o título'), true),
  artist: text(body.artist, 120, tr('o autor')),
  musicKey: text(body.musicKey, 10, tr('o tom')),
  link: linkOf(body.link),
  notes: text(body.notes, 2000, tr('as observações')),
});

module.exports = {
  panelChurch,

  /* ─── Cargos (só a liderança atribui) ─── */
  async setCargo(user, memberId, value) {
    const church = await prisma().church.findUnique({ where: { id: requireChurch(user) } });
    if (!church || !canManageChurch(user, church)) throw new ForbiddenError(tr('Apenas a liderança desta comunidade atribui cargos'));
    const cargo = value === undefined || value === null || value === '' ? null : value;
    if (cargo !== null && !CARGOS.includes(cargo)) throw new ValidationError(tr('Cargo inválido'));

    const member = await prisma().user.findFirst({
      where: { id: memberId, churchId: church.id },
      select: { id: true, birthDate: true, age: true, status: true, cargo: true, congregationId: true },
    });
    if (!member) throw new NotFoundError(tr('Membro não encontrado nesta comunidade'));
    if (cargo && (member.status !== 'active' || (isMinor(member) && cargo !== 'vertice'))) {
      throw new ValidationError(tr('Só membros adultos e ativos podem ter um cargo'));
    }
    // O auxiliar faz a chamada da sua igreja: precisa de ter uma
    if (cargo === 'auxiliar' && !member.congregationId) {
      throw new ValidationError(tr('Antes de ser auxiliar, a pessoa precisa de ter a igreja dela escolhida (Secretaria → Igrejas)'));
    }
    if (member.cargo === cargo) return { id: member.id, cargo };

    await prisma().user.update({ where: { id: member.id }, data: { cargo } });
    await notifyUser(member.id, perLang(() => (cargo
      ? { type: 'cargo', title: tr('Você agora é {0} de {1}', cargoName(cargo), church.name), body: tr('Acesse o seu painel pelo menu da sua conta.'), linkType: 'panel' }
      : { type: 'cargo', title: tr('Você deixou de ter cargo em {0}', church.name), body: tr('Continua sendo membro da comunidade.') })));
    return { id: member.id, cargo };
  },

  /* ─── Tesouraria ─── */
  // Lançamentos (de um mês, se pedido) e o saldo de sempre
  async listFinance(user, { month } = {}) {
    const church = await panelChurch(user, 'tesoureiro');
    const where = { churchId: church.id };
    if (month) {
      if (!MONTH.test(month)) throw new ValidationError(tr('Mês inválido'));
      const start = new Date(`${month}-01T00:00:00.000Z`);
      const end = new Date(start);
      end.setUTCMonth(end.getUTCMonth() + 1);
      where.date = { gte: start, lt: end };
    }
    const [entries, totals] = await Promise.all([
      prisma().financeEntry.findMany({ where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 2000 }),
      prisma().financeEntry.groupBy({ by: ['kind'], where: { churchId: church.id }, _sum: { amountCents: true } }),
    ]);
    const sum = (kind) => totals.find((t) => t.kind === kind)?._sum.amountCents || 0;
    // A descrição automática de uma doação confirmada aparece no idioma de quem lê
    return { entries: entries.map((e) => ({ ...e, description: claimDescription(e.description) })), balanceCents: sum('entrada') - sum('saida') };
  },

  async createFinance(user, body = {}) {
    const church = await panelChurch(user, 'tesoureiro');
    if (!FINANCE_KINDS.includes(body.kind)) throw new ValidationError(tr('Escolha entrada ou saída'));
    const amountCents = Math.round(Number(String(body.amount ?? '').replace(',', '.')) * 100);
    if (!Number.isFinite(amountCents) || amountCents <= 0 || amountCents > MAX_CENTS) throw new ValidationError(tr('Valor inválido'));
    return prisma().financeEntry.create({
      data: {
        kind: body.kind,
        category: text(body.category, 60, tr('a categoria'), true),
        amountCents,
        date: dateOf(body.date, true),
        description: text(body.description, 300, tr('a descrição')),
        memberId: await memberOf(church.id, body.memberId),
        // Só as entradas contam para uma campanha
        campaignId: body.kind === 'entrada' ? (await campaignOf(church.id, body.campaignId))?.id || null : null,
        createdById: user.id,
        churchId: church.id,
      },
    });
  },

  async removeFinance(user, id) {
    const church = await panelChurch(user, 'tesoureiro');
    const { count } = await prisma().financeEntry.deleteMany({ where: { id, churchId: church.id } });
    if (!count) throw new NotFoundError(tr('Lançamento não encontrado'));
  },

  /* ─── Secretaria: documentos ─── */
  async listDocuments(user) {
    const church = await panelChurch(user, 'secretario');
    return prisma().churchDocument.findMany({ where: { churchId: church.id }, select: DOCUMENT_SELECT, orderBy: { createdAt: 'desc' }, take: 1000 });
  },

  // O livro de atas: sem tipo, o documento é uma ata
  async createDocument(user, body = {}, file = null) {
    const church = await panelChurch(user, 'secretario');
    const kind = body.kind || 'ata';
    if (!DOCUMENT_KINDS.includes(kind)) throw new ValidationError(tr('Escolha o tipo de documento'));
    return prisma().churchDocument.create({
      data: {
        kind,
        title: text(body.title, 120, tr('o título'), true),
        date: dateOf(body.date),
        memberId: await memberOf(church.id, body.memberId),
        // O texto de uma ata (presentes, assuntos e decisões) pode ser longo
        notes: text(body.notes, 20000, tr('o texto')),
        mimeType: file?.mimeType || null,
        size: file ? file.data.length : null,
        data: file?.data || null,
        createdById: user.id,
        churchId: church.id,
      },
      select: DOCUMENT_SELECT,
    });
  },

  async documentFile(user, id) {
    const church = await panelChurch(user, 'secretario');
    const document = await prisma().churchDocument.findFirst({ where: { id, churchId: church.id }, select: { mimeType: true, data: true } });
    if (!document?.data) throw new NotFoundError(tr('Arquivo não encontrado'));
    return document;
  },

  async removeDocument(user, id) {
    const church = await panelChurch(user, 'secretario');
    const { count } = await prisma().churchDocument.deleteMany({ where: { id, churchId: church.id } });
    if (!count) throw new NotFoundError(tr('Documento não encontrado'));
  },

  /* ─── Doações pela app ─── */
  // Todos os membros veem as formas de doar da comunidade
  // Se a tesouraria ligou "mostrar o caixa", todos veem o saldo e a meta ao lado do botão Doar
  async getDonations(user) {
    const churchId = requireChurch(user);
    const church = await prisma().church.findUnique({ where: { id: churchId }, select: { donationConfig: true } });
    if (!church) throw new NotFoundError(tr('Comunidade não encontrada'));
    let config;
    try {
      config = { ...NO_DONATIONS, ...JSON.parse(church.donationConfig || '{}') };
    } catch {
      return NO_DONATIONS;
    }
    if (!config.showBalance) return config;
    const totals = await prisma().financeEntry.groupBy({ by: ['kind'], where: { churchId }, _sum: { amountCents: true } });
    const sum = (kind) => totals.find((t) => t.kind === kind)?._sum.amountCents || 0;
    return { ...config, balance: { cents: sum('entrada') - sum('saida'), goalCents: config.balanceGoalCents || null } };
  },

  // A tesouraria e a liderança escolhem a moeda e as formas de doar
  async saveDonations(user, body = {}) {
    const church = await panelChurch(user, 'tesoureiro');
    if (!CURRENCIES.includes(body.currency)) throw new ValidationError(tr('Escolha a moeda'));
    const methods = Array.isArray(body.methods) ? body.methods : [];
    if (methods.length > 8) throw new ValidationError(tr('No máximo 8 formas de doar'));
    // Caixa ao lado do Doar: ligado só se a tesouraria escolher; a meta é opcional
    let balanceGoalCents = null;
    if (body.balanceGoal !== undefined && body.balanceGoal !== null && String(body.balanceGoal).trim() !== '') {
      balanceGoalCents = Math.round(Number(String(body.balanceGoal).replace(',', '.')) * 100);
      if (!Number.isFinite(balanceGoalCents) || balanceGoalCents <= 0 || balanceGoalCents > MAX_CENTS) throw new ValidationError(tr('Meta do caixa inválida'));
    }
    const config = {
      currency: body.currency, message: text(body.message, 300, tr('a mensagem')), methods: methods.map(donationMethod),
      showBalance: body.showBalance === true, balanceGoalCents,
    };
    await prisma().church.update({ where: { id: church.id }, data: { donationConfig: JSON.stringify(config) } });
    return config;
  },

  /* ─── Secretaria: controle de presença (por igreja) ─── */
  // A secretaria vê e faz a chamada de todas as igrejas; o auxiliar só da sua
  async listRollCalls(user) {
    const { church, congregationId } = await attendanceScope(user);
    const rows = await prisma().rollCall.findMany({
      where: { churchId: church.id, ...(congregationId && { congregationId }) },
      include: ROLL_CALL_INCLUDE,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 300,
    });
    return rows.map(formatRollCall);
  },

  // Cria ou corrige uma chamada; a lista de presentes substitui a anterior.
  // Chamada de uma igreja: só conta (e só aceita) os jovens dessa igreja.
  async saveRollCall(user, body = {}, id = null) {
    const scope = await attendanceScope(user);
    const { church } = scope;
    let congregationId = scope.congregationId;
    if (!congregationId && body.congregationId) {
      const found = await prisma().congregation.findFirst({ where: { id: String(body.congregationId), churchId: church.id }, select: { id: true } });
      if (!found) throw new ValidationError(tr('Igreja não encontrada nesta comunidade'));
      congregationId = found.id;
    }
    const data = { date: dateOf(body.date, true), title: text(body.title, 80, tr('o encontro'), true), congregationId: congregationId || null };
    const ids = [...new Set((Array.isArray(body.presentIds) ? body.presentIds : []).map(String))];
    const members = ids.length
      ? await prisma().user.findMany({ where: { id: { in: ids }, churchId: church.id, ...(congregationId && { congregationId }) }, select: { id: true } })
      : [];
    if (members.length !== ids.length) {
      throw new ValidationError(congregationId ? tr('Há pessoas na chamada que não são desta igreja') : tr('Há pessoas na chamada que não são desta comunidade'));
    }

    // Presença marcada à mão também dá pontos (igual ao QR); quem foi desmarcado perde-os
    const before = id
      ? (await prisma().rollCallPresence.findMany({ where: { rollCallId: id }, select: { userId: true } })).map((p) => p.userId)
      : [];
    const saved = await prisma().$transaction(async (tx) => {
      let rollCallId = id;
      if (id) {
        const { count } = await tx.rollCall.updateMany({
          where: { id, churchId: church.id, ...(scope.congregationId && { congregationId: scope.congregationId }) },
          data,
        });
        if (!count) throw new NotFoundError(tr('Chamada não encontrada'));
        if (Array.isArray(body.baseIds)) {
          // Correção com a lista que a secretaria abriu: só sai quem ela desmarcou. Quem marcou
          // presença pelo QR enquanto a correção estava aberta continua na chamada.
          const removed = [...new Set(body.baseIds.map(String))].filter((u) => !ids.includes(u));
          if (removed.length) await tx.rollCallPresence.deleteMany({ where: { rollCallId: id, userId: { in: removed } } });
          const kept = new Set((await tx.rollCallPresence.findMany({ where: { rollCallId: id }, select: { userId: true } })).map((p) => p.userId));
          const added = members.filter((m) => !kept.has(m.id));
          if (added.length) await tx.rollCallPresence.createMany({ data: added.map((m) => ({ rollCallId, userId: m.id })) });
          return formatRollCall(await tx.rollCall.findUnique({ where: { id: rollCallId }, include: ROLL_CALL_INCLUDE }));
        }
        await tx.rollCallPresence.deleteMany({ where: { rollCallId: id } });
      } else {
        rollCallId = (await tx.rollCall.create({ data: { ...data, createdById: user.id, churchId: church.id } })).id;
      }
      if (members.length) await tx.rollCallPresence.createMany({ data: members.map((m) => ({ rollCallId, userId: m.id })) });
      return formatRollCall(await tx.rollCall.findUnique({ where: { id: rollCallId }, include: ROLL_CALL_INCLUDE }));
    });
    const day = new Date(saved.date).toISOString().slice(0, 10);
    const added = saved.presentIds.filter((u) => !before.includes(u));
    const removed = before.filter((u) => !saved.presentIds.includes(u));
    for (const userId of added) await points.award({ userId, action: 'presenca', refId: saved.id, day });
    // Árvore da Mocidade: quem veio ao culto deixa dourado o fruto de quem o trouxe
    for (const userId of added) await require('../tree/tree.service').onPresence(userId);
    for (const userId of removed) await points.revoke({ userId, action: 'presenca', refId: saved.id });
    return saved;
  },

  async removeRollCall(user, id) {
    const { church, congregationId } = await attendanceScope(user);
    const { count } = await prisma().rollCall.deleteMany({ where: { id, churchId: church.id, ...(congregationId && { congregationId }) } });
    if (!count) throw new NotFoundError(tr('Chamada não encontrada'));
  },

  /* ─── Regência: repertório ─── */
  async listSongs(user) {
    const church = await panelChurch(user, 'regente');
    return prisma().song.findMany({ where: { churchId: church.id }, orderBy: { title: 'asc' }, take: 2000 });
  },

  async createSong(user, body = {}) {
    const church = await panelChurch(user, 'regente');
    return prisma().song.create({ data: { ...songData(body), createdById: user.id, churchId: church.id } });
  },

  async updateSong(user, id, body = {}) {
    const church = await panelChurch(user, 'regente');
    const { count } = await prisma().song.updateMany({ where: { id, churchId: church.id }, data: songData(body) });
    if (!count) throw new NotFoundError(tr('Música não encontrada'));
    return prisma().song.findUnique({ where: { id } });
  },

  async removeSong(user, id) {
    const church = await panelChurch(user, 'regente');
    const { count } = await prisma().song.deleteMany({ where: { id, churchId: church.id } });
    if (!count) throw new NotFoundError(tr('Música não encontrada'));
  },
};
