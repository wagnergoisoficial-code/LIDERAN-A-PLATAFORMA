// Presença por QR: o código muda a cada 30 s, a foto mandada depois não serve, o bilhete de quem
// ainda não entrou na conta dura 15 minutos e a chamada de uma igreja só aceita os jovens dela
jest.mock('../src/config/database', () => {
  const db = { rollCalls: [], presences: [], congregations: [{ id: 'g1', name: 'UMADBRÁS Waterbury' }, { id: 'g2', name: 'UMADBRÁS Chicopee' }] };
  const prisma = {
    db,
    rollCall: {
      findFirst: async ({ where }) => {
        const r = db.rollCalls.find((c) => c.id === where.id && c.churchId === where.churchId
          && (where.congregationId === undefined || c.congregationId === where.congregationId));
        if (!r) return null;
        return {
          ...r,
          congregation: r.congregationId ? db.congregations.find((g) => g.id === r.congregationId) : null,
          present: db.presences.filter((p) => p.rollCallId === r.id).map((p) => ({ user: { id: p.userId, name: p.userId } })),
        };
      },
      findUnique: async ({ where }) => db.rollCalls.find((c) => c.id === where.id) || null,
    },
    rollCallPresence: {
      findUnique: async ({ where }) => db.presences.find((p) => p.rollCallId === where.rollCallId_userId.rollCallId && p.userId === where.rollCallId_userId.userId) || null,
      create: async ({ data }) => { db.presences.push(data); return data; },
    },
    congregation: { findUnique: async ({ where }) => db.congregations.find((g) => g.id === where.id) || null },
  };
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/modules/congregations/congregation.service', () => ({
  attendanceScope: async (user) => ({ church: { id: user.churchId }, congregationId: user.helperOf || null }),
}));

const { getPrismaClient } = require('../src/config/database');
const checkin = require('../src/modules/congregations/checkin.service');

const db = getPrismaClient().db;
const HOUR = 60 * 60 * 1000;
// Encontro no dia 11/12, às 19h em Connecticut (00h UTC do dia 12)
const DAY = Date.UTC(2026, 11, 11);
const AT = DAY + 24 * HOUR + 5 * 60 * 1000;
const secretaria = { id: 'sec', churchId: 'c1' };
const ana = { id: 'ana', churchId: 'c1', congregationId: 'g1' };

beforeEach(() => {
  db.presences = [];
  db.rollCalls = [
    { id: 'geral', churchId: 'c1', date: new Date(DAY), title: 'Culto de jovens', congregationId: null },
    { id: 'chicopee', churchId: 'c1', date: new Date(DAY), title: 'Ensaio', congregationId: 'g2' },
    { id: 'antiga', churchId: 'c1', date: new Date(DAY - 7 * 24 * HOUR), title: 'Culto', congregationId: null },
  ];
});

describe('QR de presença', () => {
  test('o QR da secretaria marca a presença e não conta duas vezes', async () => {
    const qr = await checkin.qrToken(secretaria, 'geral', AT);
    expect(qr.token).toHaveLength(22);
    expect(qr.expiresInMs).toBeGreaterThan(0);
    expect(qr.expiresInMs).toBeLessThanOrEqual(30000);

    const first = await checkin.checkIn(ana, 'geral', qr.token, AT + 1000);
    expect(first).toMatchObject({ title: 'Culto de jovens', alreadyMarked: false, congregation: 'UMADBRÁS Waterbury' });
    const again = await checkin.checkIn(ana, 'geral', qr.token, AT + 2000);
    expect(again.alreadyMarked).toBe(true);
    expect(db.presences).toHaveLength(1);

    const screen = await checkin.qrToken(secretaria, 'geral', AT + 3000);
    expect(screen.present).toEqual([{ id: 'ana', name: 'ana' }]);
  });

  test('quem apontou mesmo antes de mudar ainda entra; a foto mandada um minuto depois não', async () => {
    const qr = await checkin.qrToken(secretaria, 'geral', AT);
    const nextWindow = (checkin.windowAt(AT) + 1) * checkin.WINDOW_MS + 1000;
    await expect(checkin.checkIn(ana, 'geral', qr.token, nextWindow)).resolves.toMatchObject({ alreadyMarked: false });
    db.presences = [];
    await expect(checkin.checkIn(ana, 'geral', qr.token, nextWindow + checkin.WINDOW_MS)).rejects.toThrow('já mudou');
    await expect(checkin.checkIn(ana, 'geral', 'x'.repeat(22), AT)).rejects.toThrow('já mudou');
    expect(db.presences).toHaveLength(0);
  });

  test('o QR de outra chamada ou de outra comunidade não serve', async () => {
    const qr = await checkin.qrToken(secretaria, 'geral', AT);
    await expect(checkin.checkIn({ ...ana, churchId: 'c2' }, 'geral', qr.token, AT)).rejects.toThrow('não é da sua comunidade');
    const other = await checkin.qrToken(secretaria, 'chicopee', AT);
    await expect(checkin.checkIn(ana, 'geral', other.token, AT)).rejects.toThrow('já mudou');
  });

  test('a chamada de uma igreja só aceita os jovens dessa igreja', async () => {
    const qr = await checkin.qrToken(secretaria, 'chicopee', AT);
    await expect(checkin.checkIn(ana, 'chicopee', qr.token, AT)).rejects.toThrow('só da UMADBRÁS Chicopee');
    await expect(checkin.checkIn({ ...ana, congregationId: 'g2' }, 'chicopee', qr.token, AT)).resolves.toMatchObject({ alreadyMarked: false });
  });

  test('o QR só funciona no dia do encontro', async () => {
    await expect(checkin.qrToken(secretaria, 'antiga', AT)).rejects.toThrow('dia do encontro');
    await expect(checkin.qrToken(secretaria, 'geral', DAY + 3 * 24 * HOUR)).rejects.toThrow('dia do encontro');
  });

  test('o auxiliar só mostra o QR da sua igreja', async () => {
    const aux = { id: 'aux', churchId: 'c1', helperOf: 'g1' };
    await expect(checkin.qrToken(aux, 'chicopee', AT)).rejects.toThrow('Chamada não encontrada');
  });

  test('sem a conta aberta: o bilhete vale 15 minutos para entrar e confirmar', async () => {
    const qr = await checkin.qrToken(secretaria, 'geral', AT);
    const { ticket } = await checkin.issueTicket('geral', qr.token, AT);
    // Já entrou na conta 5 minutos depois: o QR mudou, o bilhete ainda vale
    await expect(checkin.checkIn(ana, 'geral', undefined, AT + 5 * 60 * 1000, ticket)).resolves.toMatchObject({ alreadyMarked: false });
    db.presences = [];
    await expect(checkin.checkIn(ana, 'geral', undefined, AT + 16 * 60 * 1000, ticket)).rejects.toThrow('já mudou');
    // O bilhete é desta chamada
    await expect(checkin.checkIn({ ...ana, congregationId: 'g2' }, 'chicopee', undefined, AT, ticket)).rejects.toThrow('já mudou');
    await expect(checkin.issueTicket('geral', 'x'.repeat(22), AT)).rejects.toThrow('já mudou');
  });
});

describe('sem conta (visitante ou cadastro no culto)', () => {
  test('o bilhete ou o código do momento abrem a chamada; código velho não', async () => {
    const qr = await checkin.qrToken(secretaria, 'geral', AT);
    await expect(checkin.callForTicket('geral', { token: qr.token }, AT)).resolves.toMatchObject({ id: 'geral', churchId: 'c1' });
    const { ticket } = await checkin.issueTicket('geral', qr.token, AT);
    await expect(checkin.callForTicket('geral', { ticket }, AT + 10 * 60 * 1000)).resolves.toMatchObject({ id: 'geral' });
    await expect(checkin.callForTicket('geral', { token: qr.token }, AT + 5 * 60 * 1000)).rejects.toThrow('já mudou');
    await expect(checkin.callForTicket('chicopee', { ticket }, AT)).rejects.toThrow('já mudou');
  });
});
