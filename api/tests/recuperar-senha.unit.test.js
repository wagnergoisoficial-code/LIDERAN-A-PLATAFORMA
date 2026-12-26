// Recuperar a senha: quem pode gerar o link, link de uso único por 24 horas, senha forte.
jest.mock('../src/shared/utils/notifier', () => {
  const sent = [];
  return { sent, notifyUser: async (userId, p) => { sent.push({ userId, ...p }); }, notifyUsers: async () => {}, preview: (s) => s };
});
jest.mock('../src/config/database', () => {
  const db = { users: [], churches: [], resets: [], logs: [] };
  const ok = (v, c) => (c && typeof c === 'object' && !(c instanceof Date) && 'in' in c ? c.in.includes(v) : c === null ? v === null || v === undefined : v === c);
  const match = (row, where = {}) => Object.entries(where).every(([k, c]) => ok(row[k], c));
  let seq = 0;
  const prisma = {
    db,
    $transaction: async (ops) => Promise.all(ops),
    user: {
      findUnique: async ({ where }) => { const u = db.users.find((x) => x.id === where.id); return u ? { ...u } : null; },
      update: async ({ where, data }) => { const u = db.users.find((x) => x.id === where.id); Object.assign(u, data); return { email: u.email }; },
    },
    church: { findUnique: async ({ where }) => db.churches.find((c) => c.id === where.id) || null },
    moderationAction: { create: async ({ data }) => { db.logs.push(data); return data; } },
    passwordReset: {
      create: async ({ data }) => { seq += 1; const r = { id: `pr${seq}`, usedAt: null, ...data }; db.resets.push(r); return r; },
      updateMany: async ({ where, data }) => { const rows = db.resets.filter((r) => match(r, where)); rows.forEach((r) => Object.assign(r, data)); return { count: rows.length }; },
      findUnique: async ({ where }) => {
        const r = db.resets.find((x) => x.tokenHash === where.tokenHash);
        if (!r) return null;
        const u = db.users.find((x) => x.id === r.userId);
        return { ...r, user: u ? { name: u.name } : null };
      },
    },
  };
  return { getPrismaClient: () => prisma };
});

const bcrypt = require('bcrypt');
const { getPrismaClient } = require('../src/config/database');
const notifier = require('../src/shared/utils/notifier');
const resets = require('../src/modules/auth/password-reset.service');

const db = getPrismaClient().db;
const T0 = new Date('2026-12-26T15:00:00Z');
const later = (h) => new Date(T0.getTime() + h * 3600 * 1000);
const WAGNER = { id: 'wag', name: 'Wagner Gois', role: 'leader', churchId: 'c1', cargos: [] };
const LIDER = { id: 'lid', name: 'Outro Líder', role: 'leader', churchId: 'c1', cargos: [] };
const SECRETARIA = { id: 'sec', name: 'Secretária', role: 'member', churchId: 'c1', cargos: ['secretario'] };
const JOVEM = { id: 'jov', name: 'Jovem Comum', role: 'member', churchId: 'c1', cargos: [] };
const ADMIN = { id: 'adm', name: 'Administrador', role: 'admin', churchId: null, cargos: [] };

beforeEach(() => {
  Object.values(db).forEach((l) => { l.length = 0; });
  notifier.sent.length = 0;
  db.churches.push({ id: 'c1', leaderID: 'wag' }, { id: 'c2', leaderID: 'x' });
  db.users.push(
    { ...WAGNER, email: 'wag@t.com' }, { ...LIDER, email: 'lid@t.com' }, { ...SECRETARIA, email: 'sec@t.com' }, { ...JOVEM, email: 'jov@t.com' },
    { id: 'kel', name: 'Keliane Souza', role: 'member', churchId: 'c1', email: 'kel@t.com' },
    { id: 'semigreja', name: 'Sem Igreja', role: 'leader', churchId: null, email: 'si@t.com' },
    { id: 'fora', name: 'De Fora', role: 'member', churchId: 'c2', email: 'f@t.com' },
    { ...ADMIN, email: 'adm@t.com' },
  );
});

describe('quem pode gerar o link', () => {
  test('o líder gera para um jovem: guarda só o hash, registra e avisa a pessoa', async () => {
    const link = await resets.createLink(WAGNER, 'kel', { now: T0 });
    expect(link).toMatchObject({ firstName: 'Keliane', name: 'Keliane Souza' });
    expect(link.token.length).toBeGreaterThanOrEqual(30);
    expect(db.resets[0].tokenHash).toBe(resets.hashOf(link.token));
    expect(db.resets[0].tokenHash).not.toBe(link.token);
    expect(db.resets[0].expiresAt).toEqual(later(24));
    expect(db.logs[0]).toMatchObject({ action: 'password_link', userId: 'kel', actorId: 'wag' });
    expect(notifier.sent[0]).toMatchObject({ userId: 'kel', title: 'Link para criar uma senha nova' });
  });

  test('a secretaria gera só para jovens', async () => {
    await expect(resets.createLink(SECRETARIA, 'kel', { now: T0 })).resolves.toBeTruthy();
    await expect(resets.createLink(SECRETARIA, 'lid', { now: T0 })).rejects.toThrow('Só a liderança');
    await expect(resets.createLink(SECRETARIA, 'wag', { now: T0 })).rejects.toThrow('criador da comunidade');
  });

  test('jovem sem cargo, outra comunidade e conta sem comunidade: não', async () => {
    await expect(resets.createLink(JOVEM, 'kel', { now: T0 })).rejects.toThrow('liderança e a secretaria');
    await expect(resets.createLink(WAGNER, 'fora', { now: T0 })).rejects.toThrow('sua comunidade');
    await expect(resets.createLink(WAGNER, 'semigreja', { now: T0 })).rejects.toThrow('sua comunidade');
  });

  test('o líder não gera para o criador da comunidade; o criador, para ele mesmo, pode', async () => {
    await expect(resets.createLink(LIDER, 'wag', { now: T0 })).rejects.toThrow('criador da comunidade');
    await expect(resets.createLink(WAGNER, 'wag', { now: T0 })).resolves.toBeTruthy();
    await expect(resets.createLink(WAGNER, 'lid', { now: T0 })).resolves.toBeTruthy();
  });

  test('o administrador gera para qualquer jovem ou líder, até sem comunidade, mas não para administrador', async () => {
    await expect(resets.createLink(ADMIN, 'semigreja', { now: T0 })).resolves.toBeTruthy();
    await expect(resets.createLink(ADMIN, 'fora', { now: T0 })).resolves.toBeTruthy();
    await expect(resets.createLink(ADMIN, 'adm', { now: T0 })).rejects.toThrow('Não é possível');
  });
});

describe('usar o link', () => {
  test('cria a senha nova, e o link não serve de novo', async () => {
    const { token } = await resets.createLink(WAGNER, 'kel', { now: T0 });
    expect(await resets.check(token, { now: later(1) })).toMatchObject({ valid: true, firstName: 'Keliane' });
    const done = await resets.use(token, 'NovaSenha1', { now: later(1) });
    expect(done).toEqual({ email: 'kel@t.com' });
    expect(await bcrypt.compare('NovaSenha1', db.users.find((u) => u.id === 'kel').password)).toBe(true);
    expect((await resets.check(token, { now: later(2) })).valid).toBe(false);
    await expect(resets.use(token, 'OutraSenha2', { now: later(2) })).rejects.toThrow('já foi usado ou venceu');
  });

  test('depois de 24 horas o link vence', async () => {
    const { token } = await resets.createLink(WAGNER, 'kel', { now: T0 });
    expect((await resets.check(token, { now: later(25) })).valid).toBe(false);
    await expect(resets.use(token, 'NovaSenha1', { now: later(25) })).rejects.toThrow('venceu');
  });

  test('gerar um link novo cancela o anterior', async () => {
    const first = await resets.createLink(WAGNER, 'kel', { now: T0 });
    const second = await resets.createLink(WAGNER, 'kel', { now: later(1) });
    expect((await resets.check(first.token, { now: later(1) })).valid).toBe(false);
    expect((await resets.check(second.token, { now: later(1) })).valid).toBe(true);
  });

  test('senha fraca não gasta o link', async () => {
    const { token } = await resets.createLink(WAGNER, 'kel', { now: T0 });
    await expect(resets.use(token, 'fraca', { now: later(1) })).rejects.toThrow('pelo menos 8 caracteres');
    expect((await resets.check(token, { now: later(1) })).valid).toBe(true);
  });

  test('código inventado não abre nada', async () => {
    expect((await resets.check('inventado', { now: T0 })).valid).toBe(false);
    await expect(resets.use('inventado', 'NovaSenha1', { now: T0 })).rejects.toThrow('já foi usado ou venceu');
  });
});
