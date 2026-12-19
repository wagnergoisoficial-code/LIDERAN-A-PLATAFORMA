// QR fixo na porta de cada igreja: o QR não muda, então só vale com o celular perto do local
// que um líder salvou estando na igreja. A chamada do dia é criada sozinha, uma por igreja.
jest.mock('../src/config/database', () => {
  const db = { congregations: [], rollCalls: [] };
  let seq = 0;
  const match = (row, where = {}) => Object.entries(where).every(([k, v]) => (v instanceof Date ? row[k]?.getTime() === v.getTime() : row[k] === v));
  const pick = (row, select) => (row && select ? Object.fromEntries(Object.keys(select).map((k) => [k, row[k] ?? null])) : row && { ...row });
  const prisma = {
    db,
    congregation: {
      findUnique: jest.fn(async ({ where, select }) => pick(db.congregations.find((c) => match(c, where)), select) || null),
      findFirst: jest.fn(async ({ where, select }) => pick(db.congregations.find((c) => match(c, where)), select) || null),
      findMany: jest.fn(async ({ where, select }) => db.congregations.filter((c) => match(c, where)).map((c) => pick(c, select))),
      update: jest.fn(async ({ where, data, select }) => { const c = db.congregations.find((x) => match(x, where)); Object.assign(c, data); return pick(c, select); }),
    },
    rollCall: {
      findFirst: jest.fn(async ({ where, select }) => {
        await new Promise((r) => setTimeout(r, 5)); // como o banco de verdade: demora um pouco
        return pick(db.rollCalls.find((c) => match(c, where)), select) || null;
      }),
      create: jest.fn(async ({ data, select }) => { const row = { id: `chamada${++seq}`, createdAt: new Date(), ...data }; db.rollCalls.push(row); return pick(row, select); }),
    },
  };
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/modules/congregations/congregation.service', () => ({
  attendanceScope: async (user) => {
    if (!user.cargo) { const { ForbiddenError } = require('../src/shared/errors/AppError'); throw new ForbiddenError('A chamada é só para a secretaria e para os auxiliares de cada igreja'); }
    return { church: { id: user.churchId }, congregationId: user.cargo === 'auxiliar' ? user.congregationId : null };
  },
}));
jest.mock('../src/modules/points/points.service', () => ({ award: jest.fn(async () => ({ points: 10 })) }));

const express = require('express');
const request = require('supertest');
const { getPrismaClient } = require('../src/config/database');
const door = require('../src/modules/congregations/door.service');
const checkin = require('../src/modules/congregations/checkin.service');
const errorMiddleware = require('../src/shared/middlewares/error.middleware');

const db = getPrismaClient().db;
// Igreja de Waterbury (ponto de teste) e lugares a uma certa distância dela
const IGREJA = { latitude: 41.5582, longitude: -73.0515 };
const norte = (m) => ({ latitude: IGREJA.latitude + m / 111320, longitude: IGREJA.longitude });
// 20/12/2026, 19h em Connecticut (00h UTC do dia 21)
const CULTO = Date.UTC(2026, 11, 21, 0, 0);
const DIA = new Date('2026-12-20T00:00:00.000Z');

const lider = { id: 'lider', churchId: 'c1', cargo: 'secretario' };
const auxiliarChicopee = { id: 'aux', churchId: 'c1', cargo: 'auxiliar', congregationId: 'g2' };
const jovem = { id: 'jovem', churchId: 'c1', congregationId: 'g1' };

beforeEach(() => {
  db.rollCalls.length = 0;
  db.congregations.length = 0;
  db.congregations.push(
    { id: 'g1', name: 'UMADBRÁS Waterbury', churchId: 'c1', latitude: null, longitude: null, locationSetAt: null, locationSetById: null, address: null },
    { id: 'g2', name: 'UMADBRÁS Chicopee', churchId: 'c1', latitude: null, longitude: null, locationSetAt: null, locationSetById: null, address: null },
    { id: 'g9', name: 'Outra comunidade', churchId: 'c9', latitude: null, longitude: null, locationSetAt: null, locationSetById: null, address: null },
  );
});

const salvarLocal = () => door.saveLocation(lider, 'g1', { ...IGREJA, accuracy: 20 });
const chave = (id = 'g1') => door.doorKey(id);

describe('Painel: QR da porta e local da igreja', () => {
  test('o líder vê o QR de cada igreja da comunidade; o auxiliar só o da sua; quem não tem cargo não vê', async () => {
    const all = await door.list(lider);
    expect(all.map((d) => d.name)).toEqual(['UMADBRÁS Waterbury', 'UMADBRÁS Chicopee']);
    expect(all[0]).toMatchObject({ id: 'g1', key: chave('g1'), located: false });
    expect(all[0].key).toHaveLength(22);
    expect((await door.list(auxiliarChicopee)).map((d) => d.id)).toEqual(['g2']);
    await expect(door.list(jovem)).rejects.toThrow('secretaria');
  });

  test('salvar o local pede uma localização boa e só da igreja que a pessoa cuida', async () => {
    await expect(door.saveLocation(lider, 'g1', { ...IGREJA, accuracy: 600 })).rejects.toThrow('imprecisa');
    await expect(door.saveLocation(lider, 'g1', { latitude: 'x', longitude: null, accuracy: 10 })).rejects.toThrow('Ligue a localização');
    await expect(door.saveLocation(auxiliarChicopee, 'g1', { ...IGREJA, accuracy: 10 })).rejects.toThrow('sua igreja');
    await expect(door.saveLocation(lider, 'g9', { ...IGREJA, accuracy: 10 })).rejects.toThrow('não encontrada');
    const saved = await salvarLocal();
    expect(saved).toMatchObject({ id: 'g1', located: true });
    expect(db.congregations[0]).toMatchObject({ latitude: IGREJA.latitude, longitude: IGREJA.longitude, locationSetById: 'lider' });
  });
});

describe('Painel: salvar o local pelo endereço', () => {
  const resposta = (data, ok = true) => ({ ok, json: async () => data });
  const census = (match) => resposta({ result: { addressMatches: match ? [match] : [] } });
  afterEach(() => { delete global.fetch; });

  test('acha o endereço no Census e salva o ponto e o endereço achado', async () => {
    global.fetch = jest.fn(async () => census({ matchedAddress: '123 MAIN ST, WATERBURY, CT, 06702', coordinates: { x: IGREJA.longitude, y: IGREJA.latitude } }));
    const saved = await door.saveAddress(lider, 'g1', { address: '  123 Main St,   Waterbury, CT ' });
    expect(saved).toMatchObject({ id: 'g1', located: true, address: '123 MAIN ST, WATERBURY, CT, 06702', latitude: IGREJA.latitude, longitude: IGREJA.longitude });
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch.mock.calls[0][0]).toContain('geocoding.geo.census.gov');
    expect(global.fetch.mock.calls[0][0]).toContain(encodeURIComponent('123 Main St, Waterbury, CT'));
    expect(db.congregations[0]).toMatchObject({ locationSetById: 'lider', address: '123 MAIN ST, WATERBURY, CT, 06702' });
    // Depois disso o QR da porta já funciona na igreja
    await expect(door.ticket({ congregationId: 'g1', key: chave(), ...norte(60), accuracy: 20 }, CULTO)).resolves.toMatchObject({ congregation: 'UMADBRÁS Waterbury' });
  });

  test('sem resultado no Census, tenta o OpenStreetMap', async () => {
    global.fetch = jest.fn()
      .mockResolvedValueOnce(census(null))
      .mockResolvedValueOnce(resposta([{ lat: String(IGREJA.latitude), lon: String(IGREJA.longitude), display_name: 'Igreja, Main Street, Waterbury, Connecticut' }]));
    const saved = await door.saveAddress(lider, 'g1', { address: '123 Main St, Waterbury, CT' });
    expect(saved).toMatchObject({ located: true, address: 'Igreja, Main Street, Waterbury, Connecticut' });
    expect(global.fetch.mock.calls[1][0]).toContain('nominatim.openstreetmap.org');
  });

  test('endereço que não existe, serviço fora do ar ou texto curto: avisa e não salva', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce(census(null)).mockResolvedValueOnce(resposta([]));
    await expect(door.saveAddress(lider, 'g1', { address: '99999 Rua Inventada, Lugar Nenhum' })).rejects.toThrow('Não achei');
    global.fetch = jest.fn(async () => { throw new Error('rede'); });
    await expect(door.saveAddress(lider, 'g1', { address: '123 Main St, Waterbury, CT' })).rejects.toThrow('Tente de novo');
    global.fetch = jest.fn(async () => resposta({}, false));
    await expect(door.saveAddress(lider, 'g1', { address: '123 Main St, Waterbury, CT' })).rejects.toThrow('Tente de novo');
    await expect(door.saveAddress(lider, 'g1', { address: 'Rua' })).rejects.toThrow('endereço completo');
    await expect(door.saveAddress(auxiliarChicopee, 'g1', { address: '123 Main St, Waterbury, CT' })).rejects.toThrow('sua igreja');
    expect(db.congregations[0].latitude).toBeNull();
  });

  test('salvar depois pelo GPS troca o ponto e apaga o endereço antigo', async () => {
    global.fetch = jest.fn(async () => census({ matchedAddress: '123 MAIN ST, WATERBURY, CT, 06702', coordinates: { x: -73.0, y: 41.5 } }));
    await door.saveAddress(lider, 'g1', { address: '123 Main St, Waterbury, CT' });
    const gps = await salvarLocal();
    expect(gps).toMatchObject({ address: null, latitude: IGREJA.latitude });
  });
});

describe('Jovem na porta', () => {
  test('QR com chave errada ou de outra igreja não serve', async () => {
    await salvarLocal();
    await expect(door.info('g1', 'x'.repeat(22))).rejects.toThrow('não é válido');
    await expect(door.info('g1', chave('g2'))).rejects.toThrow('não é válido');
    await expect(door.ticket({ congregationId: 'g1', key: chave('g2'), ...IGREJA, accuracy: 10 }, CULTO)).rejects.toThrow('não é válido');
    expect(await door.info('g1', chave('g1'))).toEqual({ name: 'UMADBRÁS Waterbury', located: true });
  });

  test('antes de o líder salvar o local, o QR avisa e não marca nada', async () => {
    expect(await door.info('g1', chave())).toEqual({ name: 'UMADBRÁS Waterbury', located: false });
    await expect(door.ticket({ congregationId: 'g1', key: chave(), ...IGREJA, accuracy: 10 }, CULTO)).rejects.toThrow('ainda não salvou');
    expect(db.rollCalls).toHaveLength(0);
  });

  test('em casa (a 2 km) a foto do QR não serve; sem localização ou com GPS muito ruim também não', async () => {
    await salvarLocal();
    await expect(door.ticket({ congregationId: 'g1', key: chave(), ...norte(2000), accuracy: 10 }, CULTO)).rejects.toThrow('precisa estar na UMADBRÁS Waterbury');
    await expect(door.ticket({ congregationId: 'g1', key: chave() }, CULTO)).rejects.toThrow('Ligue a localização');
    await expect(door.ticket({ congregationId: 'g1', key: chave(), ...IGREJA, accuracy: 5000 }, CULTO)).rejects.toThrow('imprecisa');
    expect(db.rollCalls).toHaveLength(0);
  });

  test('dentro da igreja: cria a chamada do dia e dá um bilhete que marca a presença', async () => {
    await salvarLocal();
    const res = await door.ticket({ congregationId: 'g1', key: chave(), ...norte(80), accuracy: 30 }, CULTO);
    expect(res).toMatchObject({ title: 'Culto de jovens', congregation: 'UMADBRÁS Waterbury' });
    expect(db.rollCalls).toHaveLength(1);
    expect(db.rollCalls[0]).toMatchObject({ churchId: 'c1', congregationId: 'g1', createdById: 'lider', title: 'Culto de jovens' });
    expect(db.rollCalls[0].date.toISOString()).toBe(DIA.toISOString());
    expect(checkin.validTicket(res.rollCallId, res.ticket, CULTO + 60 * 1000)).toBe(true);
    expect(checkin.validTicket(res.rollCallId, res.ticket, CULTO + 16 * 60 * 1000)).toBe(false);
  });

  test('GPS impreciso dentro do prédio: a folga aceita quem está perto, até um limite', async () => {
    await salvarLocal();
    await expect(door.ticket({ congregationId: 'g1', key: chave(), ...norte(350), accuracy: 300 }, CULTO)).resolves.toMatchObject({ congregation: 'UMADBRÁS Waterbury' });
    await expect(door.ticket({ congregationId: 'g1', key: chave(), ...norte(450), accuracy: 300 }, CULTO)).rejects.toThrow('precisa estar');
  });

  test('vários jovens ao mesmo tempo: uma chamada só no dia; no dia seguinte, outra', async () => {
    await salvarLocal();
    const scans = await Promise.all(Array.from({ length: 6 }, () => door.ticket({ congregationId: 'g1', key: chave(), ...IGREJA, accuracy: 15 }, CULTO)));
    expect(new Set(scans.map((s) => s.rollCallId)).size).toBe(1);
    expect(db.rollCalls).toHaveLength(1);
    // Às 23h do mesmo dia em Connecticut ainda é o mesmo culto
    const late = await door.ticket({ congregationId: 'g1', key: chave(), ...IGREJA, accuracy: 15 }, Date.UTC(2026, 11, 21, 4, 0));
    expect(late.rollCallId).toBe(scans[0].rollCallId);
    const next = await door.ticket({ congregationId: 'g1', key: chave(), ...IGREJA, accuracy: 15 }, CULTO + 24 * 60 * 60 * 1000);
    expect(next.rollCallId).not.toBe(scans[0].rollCallId);
    expect(db.rollCalls).toHaveLength(2);
  });

  test('se a secretaria já criou a chamada de hoje (da igreja ou de todas), o QR da porta usa a dela', async () => {
    await salvarLocal();
    db.rollCalls.push({ id: 'todas', churchId: 'c1', date: DIA, title: 'Encontro', congregationId: null, createdAt: new Date() });
    expect((await door.ticket({ congregationId: 'g1', key: chave(), ...IGREJA, accuracy: 15 }, CULTO)).rollCallId).toBe('todas');
    db.rollCalls.push({ id: 'waterbury', churchId: 'c1', date: DIA, title: 'Ensaio', congregationId: 'g1', createdAt: new Date() });
    expect(await door.ticket({ congregationId: 'g1', key: chave(), ...IGREJA, accuracy: 15 }, CULTO)).toMatchObject({ rollCallId: 'waterbury', title: 'Ensaio' });
    expect(db.rollCalls).toHaveLength(2);
  });
});

describe('Rotas', () => {
  const app = express();
  app.use(express.json());
  app.use('/api/attendance', require('../src/routes/attendance.routes'));
  app.use(errorMiddleware);

  test('a página da porta lê o nome da igreja e pede o bilhete sem conta aberta', async () => {
    await salvarLocal();
    const info = await request(app).get(`/api/attendance/door/g1?k=${chave()}`);
    expect(info.status).toBe(200);
    expect(info.body.data).toEqual({ name: 'UMADBRÁS Waterbury', located: true });
    expect((await request(app).get('/api/attendance/door/g1?k=errada')).status).toBe(400);
    const far = await request(app).post('/api/attendance/door').send({ congregationId: 'g1', key: chave(), ...norte(3000), accuracy: 10 });
    expect(far.status).toBe(400);
    const near = await request(app).post('/api/attendance/door').send({ congregationId: 'g1', key: chave(), ...IGREJA, accuracy: 10 });
    expect(near.status).toBe(200);
    expect(near.body.data).toMatchObject({ congregation: 'UMADBRÁS Waterbury' });
    expect(near.body.data.ticket).toMatch(/^\d+\./);
  });
});

test('o dia do culto segue o horário de Connecticut', () => {
  expect(door.dayOf(Date.UTC(2026, 11, 21, 2, 30)).toISOString()).toBe('2026-12-20T00:00:00.000Z');
  expect(door.dayOf(Date.UTC(2026, 11, 20, 15, 0)).toISOString()).toBe('2026-12-20T00:00:00.000Z');
  const ponto = (p) => ({ lat: p.latitude, lng: p.longitude });
  expect(door.distanceM(ponto(IGREJA), ponto(norte(1000)))).toBeGreaterThan(990);
  expect(door.distanceM(ponto(IGREJA), ponto(norte(1000)))).toBeLessThan(1010);
});
