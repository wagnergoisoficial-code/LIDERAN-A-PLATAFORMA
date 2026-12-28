// Presença por QR Code: a secretaria (ou o auxiliar da igreja) mostra um QR que muda a cada 30 segundos;
// o jovem aponta a câmera, abre a Fourux e a presença entra na chamada daquele encontro.
// O QR muda para não servir uma foto mandada pelo WhatsApp a quem está em casa.
const crypto = require('crypto');
const { getPrismaClient } = require('../../config/database');
const config = require('../../config/environment');
const { ValidationError, NotFoundError, ForbiddenError } = require('../../shared/errors/AppError');
const { attendanceScope } = require('./congregation.service');
const points = require('../points/points.service');
const { tr, trKey, trData } = require('../../shared/i18n');

// Títulos prontos das chamadas: gravados em português e traduzidos ao mostrar, com trData
const CALL_TITLES = [trKey('Culto de jovens'), trKey('Ensaio'), trKey('Reunião'), trKey('Encontro')];

const WINDOW_MS = 30 * 1000;
// A chamada só aceita presenças por QR perto do dia do encontro (o dia é guardado à meia-noite UTC)
const DAY_TOLERANCE_MS = 36 * 60 * 60 * 1000;

const prisma = () => getPrismaClient();

const sign = (rollCallId, window) =>
  crypto.createHmac('sha256', `${config.jwt.secret}:presenca-qr`).update(`${rollCallId}:${window}`).digest('base64url').slice(0, 22);

const windowAt = (now) => Math.floor(now / WINDOW_MS);

const isNearToday = (date, now = Date.now()) => Math.abs(now - new Date(date).getTime() - 12 * 60 * 60 * 1000) <= DAY_TOLERANCE_MS;

// Aceita o código atual e o anterior (quem apontou mesmo antes de mudar não perde a presença)
const validToken = (rollCallId, token, now = Date.now()) => {
  if (typeof token !== 'string' || token.length !== 22) return false;
  const current = windowAt(now);
  return [current, current - 1].some((w) => {
    const expected = Buffer.from(sign(rollCallId, w));
    const given = Buffer.from(token);
    return expected.length === given.length && crypto.timingSafeEqual(expected, given);
  });
};

// Quem leu o QR sem estar com a conta aberta no celular recebe um bilhete de 15 minutos para entrar
// e confirmar (o QR já terá mudado quando terminar de entrar)
const TICKET_MS = 15 * 60 * 1000;
const ticketSig = (rollCallId, expiresAt) =>
  crypto.createHmac('sha256', `${config.jwt.secret}:presenca-bilhete`).update(`${rollCallId}:${expiresAt}`).digest('base64url').slice(0, 27);

// Bilhete de 15 minutos para uma chamada (também usado pelo QR fixo da porta)
const ticketFor = (rollCallId, now = Date.now()) => {
  const expiresAt = now + TICKET_MS;
  return { ticket: `${expiresAt}.${ticketSig(rollCallId, expiresAt)}`, expiresAt };
};

const issueTicket = async (rollCallId, token, now = Date.now()) => {
  const id = String(rollCallId || '');
  if (!validToken(id, token, now)) throw new ValidationError(tr('Este QR já mudou. Aponte a câmera de novo para a tela da secretaria.'));
  const call = await prisma().rollCall.findUnique({ where: { id }, select: { id: true, date: true } });
  if (!call || !isNearToday(call.date, now)) throw new NotFoundError(tr('Chamada não encontrada'));
  return ticketFor(call.id, now);
};

const validTicket = (rollCallId, ticket, now = Date.now()) => {
  if (typeof ticket !== 'string' || ticket.length > 60) return false;
  const [at, sig] = ticket.split('.');
  const expiresAt = Number(at);
  if (!Number.isFinite(expiresAt) || expiresAt < now || expiresAt > now + TICKET_MS || !sig) return false;
  const expected = Buffer.from(ticketSig(rollCallId, expiresAt));
  const given = Buffer.from(sig);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
};

/** Sem conta: a chamada do QR, validada pelo bilhete (15 min) ou pelo código do momento. */
const callForTicket = async (rollCallId, { ticket, token } = {}, now = Date.now()) => {
  const id = String(rollCallId || '');
  if (!validTicket(id, ticket, now) && !validToken(id, token, now)) {
    throw new ValidationError(tr('Este QR já mudou. Aponte a câmera de novo para a tela da secretaria.'));
  }
  const call = await prisma().rollCall.findUnique({ where: { id }, select: { id: true, date: true, title: true, churchId: true, congregationId: true } });
  if (!call || !isNearToday(call.date, now)) throw new NotFoundError(tr('Chamada não encontrada'));
  return call;
};

/** Para a tela da secretaria: o código do momento, quanto tempo dura e quem já está presente. */
const qrToken = async (user, rollCallId, now = Date.now()) => {
  const { church, congregationId } = await attendanceScope(user);
  const call = await prisma().rollCall.findFirst({
    where: { id: rollCallId, churchId: church.id, ...(congregationId && { congregationId }) },
    select: {
      id: true, date: true, title: true,
      congregation: { select: { name: true } },
      present: { select: { user: { select: { id: true, name: true } } } },
      visitors: { where: { status: { not: 'rejected' } }, select: { id: true, name: true, invitedByText: true }, orderBy: { createdAt: 'asc' } },
    },
  });
  if (!call) throw new NotFoundError(tr('Chamada não encontrada'));
  if (!isNearToday(call.date, now)) throw new ValidationError(tr('O QR só funciona no dia do encontro. Crie a chamada de hoje.'));
  const window = windowAt(now);
  return {
    token: sign(call.id, window),
    expiresInMs: (window + 1) * WINDOW_MS - now,
    title: trData(call.title),
    congregation: call.congregation?.name || null,
    present: call.present.map((p) => p.user),
    visitors: call.visitors || [],
  };
};

/** O jovem que leu o QR: marca a presença (se já estava marcada, não conta duas vezes). */
const checkIn = async (user, rollCallId, token, now = Date.now(), ticket = null) => {
  const call = await prisma().rollCall.findFirst({
    where: { id: String(rollCallId), churchId: user.churchId || '__sem_comunidade__' },
    select: { id: true, title: true, date: true, congregationId: true, congregation: { select: { name: true } } },
  });
  if (!call) throw new NotFoundError(tr('Esta chamada não é da sua comunidade'));
  if (!validToken(call.id, token, now) && !validTicket(call.id, ticket, now)) {
    throw new ValidationError(tr('Este QR já mudou. Aponte a câmera de novo para a tela da secretaria.'));
  }
  if (!isNearToday(call.date, now)) throw new ValidationError(tr('Esta chamada já terminou'));
  if (call.congregationId && call.congregationId !== user.congregationId) {
    throw new ForbiddenError(tr('Esta chamada é só da {0}. Fale com a secretaria.', call.congregation?.name || tr('outra igreja')));
  }

  const existing = await prisma().rollCallPresence.findUnique({ where: { rollCallId_userId: { rollCallId: call.id, userId: user.id } } });
  if (!existing) {
    try {
      await prisma().rollCallPresence.create({ data: { rollCallId: call.id, userId: user.id } });
    } catch (error) {
      if (error?.code !== 'P2002') throw error;
    }
  }

  const mine = user.congregationId
    ? await prisma().congregation.findUnique({ where: { id: user.congregationId }, select: { name: true } })
    : null;
  const award = existing ? null
    : await points.award({ userId: user.id, action: 'presenca', refId: call.id, day: new Date(call.date).toISOString().slice(0, 10) });
  // Árvore da Mocidade: quem trouxe esta pessoa ganha o fruto dourado (nunca faz falhar o check-in)
  if (!existing) await require('../tree/tree.service').onPresence(user.id);
  return { title: trData(call.title), alreadyMarked: !!existing, congregation: mine?.name || null, points: award?.points || 0 };
};

module.exports = { qrToken, checkIn, issueTicket, callForTicket, validToken, validTicket, ticketFor, sign, windowAt, isNearToday, WINDOW_MS, CALL_TITLES };
