const { getPrismaClient } = require('../../config/database');
const { ValidationError, NotFoundError } = require('../../shared/errors/AppError');
const { requireChurch } = require('../../shared/utils/church.util');
const { notifyUsers, preview } = require('../../shared/utils/notifier');
const { perLang, tr, trData, trKey } = require('../../shared/i18n');

// Rádio Fourux: uma só para todas as comunidades. O administrador cola o link da transmissão;
// os jovens ouvem dentro da plataforma e mandam pedidos de oração e de louvor, que só o administrador vê.
const KINDS = ['oracao', 'louvor'];
const LIMITS = { oracao: 500, louvor: 120 };
const MAX_DEDICATION = 80;
const PER_HOUR = 5;
const HOUR = 60 * 60 * 1000;
// Nome de quando o administrador não escolheu outro (gravado em português, mostrado no idioma de quem lê)
const DEFAULT_NAME = trKey('Rádio Fourux');

// O site é https: um link http não toca no navegador
const httpsUrl = (value) => {
  try {
    const url = new URL(String(value || '').trim());
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
};

const text = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

class RadioService {
  get prisma() {
    return getPrismaClient();
  }

  async config() {
    const c = await this.prisma.radioConfig.findUnique({ where: { id: 'radio' } });
    const name = c?.name || DEFAULT_NAME;
    return { name: name === DEFAULT_NAME ? trData(name) : name, streamUrl: c?.streamUrl || null, live: !!c?.streamUrl };
  }

  // Administrador: link da transmissão (vazio desliga a rádio)
  async setConfig({ streamUrl, name }) {
    const raw = text(streamUrl);
    const url = raw ? httpsUrl(raw) : null;
    if (raw && !url) throw new ValidationError(tr('Cole o link da transmissão começando com https:// (link http não toca no site)'));
    const chosen = text(name).slice(0, 40);
    // Vazio, ou o nome de sempre lido em inglês: fica o de sempre
    const title = !chosen || chosen === trData(DEFAULT_NAME) ? DEFAULT_NAME : chosen;
    await this.prisma.radioConfig.upsert({
      where: { id: 'radio' },
      create: { id: 'radio', name: title, streamUrl: url },
      update: { name: title, streamUrl: url },
    });
    return this.config();
  }

  async request(user, { kind, text: body, dedication, anonymous }) {
    const churchId = requireChurch(user);
    if (!KINDS.includes(kind)) throw new ValidationError(tr('Escolha: pedido de oração ou de louvor'));
    const content = text(body);
    const min = kind === 'oracao' ? 3 : 2;
    if (content.length < min) throw new ValidationError(kind === 'oracao' ? tr('Escreva o seu pedido de oração') : tr('Escreva o nome do louvor'));
    if (content.length > LIMITS[kind]) throw new ValidationError(tr('O pedido pode ter no máximo {0} caracteres', LIMITS[kind]));
    const forWho = kind === 'louvor' ? text(dedication).slice(0, MAX_DEDICATION) : '';

    const recent = await this.prisma.radioRequest.count({ where: { userId: user.id, createdAt: { gte: new Date(Date.now() - HOUR) } } });
    if (recent >= PER_HOUR) throw new ValidationError(tr('Você já mandou {0} pedidos nesta hora. Tente de novo mais tarde.', PER_HOUR));

    const saved = await this.prisma.radioRequest.create({
      data: { kind, text: content, dedication: forWho || null, anonymous: anonymous === true, churchId, userId: user.id },
    });

    // Só o administrador recebe (no sininho da administração)
    const admins = await this.prisma.user.findMany({ where: { role: 'admin' }, select: { id: true } });
    await notifyUsers(admins.map((a) => a.id), perLang(() => ({
      type: 'radio_request',
      title: kind === 'oracao' ? tr('Pedido de oração para a rádio') : tr('Pedido de louvor para a rádio'),
      body: preview(content),
      linkType: 'radio',
    })));
    return { id: saved.id, kind: saved.kind, status: saved.status, createdAt: saved.createdAt };
  }

  // Os pedidos da própria pessoa, para ela ver quando foi lido no ar
  async mine(user) {
    const rows = await this.prisma.radioRequest.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, kind: true, text: true, dedication: true, anonymous: true, status: true, createdAt: true },
    });
    return rows;
  }

  // Administrador: todos os pedidos, de todas as comunidades
  async list({ status } = {}) {
    const rows = await this.prisma.radioRequest.findMany({
      where: ['new', 'read'].includes(status) ? { status } : {},
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { user: { select: { id: true, name: true, church: { select: { name: true } } } } },
    });
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      text: r.text,
      dedication: r.dedication,
      anonymous: r.anonymous,
      status: r.status,
      createdAt: r.createdAt,
      name: r.user?.name || tr('Alguém'),
      church: r.user?.church?.name || null,
    }));
  }

  async mark(id, status) {
    if (!['new', 'read'].includes(status)) throw new ValidationError(tr('Situação inválida'));
    const row = await this.prisma.radioRequest.findUnique({ where: { id: String(id) } });
    if (!row) throw new NotFoundError(tr('Pedido não encontrado'));
    await this.prisma.radioRequest.update({ where: { id: row.id }, data: { status } });
    return { id: row.id, status };
  }
}

module.exports = new RadioService();
module.exports.httpsUrl = httpsUrl;
