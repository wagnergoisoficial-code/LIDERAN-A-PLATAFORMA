// Árvore da Mocidade: os testes pedidos (quem me trouxe + confirmação, cadastro pelo link, check-in dourado,
// conta repetida, conta apagada) e as regras em volta (Não, menor, ciclo, níveis, liderança).
// Banco em memória que entende as consultas do serviço.
jest.mock('../src/config/database', () => {
  const tables = { user: [], church: [], treeLink: [], userDevice: [], rollCall: [], rollCallPresence: [] };
  // Relações usadas pelo serviço: nome → [tabela, campo com o id]
  const RELATIONS = {
    treeLink: { child: ['user', 'childId'], parent: ['user', 'parentId'] },
    userDevice: { user: ['user', 'userId'] },
    rollCallPresence: { rollCall: ['rollCall', 'rollCallId'] },
  };
  let seq = 0;
  const cmp = (value, cond) => {
    if (cond === null) return value === null || value === undefined;
    if (typeof cond !== 'object' || cond instanceof Date) return value === cond;
    return Object.entries(cond).every(([op, v]) => {
      if (op === 'in') return v.includes(value);
      if (op === 'not') return v === null ? value !== null && value !== undefined : value !== v;
      throw new Error(`operador ${op}`);
    });
  };
  const related = (name, row, key) => {
    const [table, field] = RELATIONS[name][key];
    return tables[table].find((r) => r.id === row[field]) || null;
  };
  const match = (name, row, where = {}) => Object.entries(where).every(([k, v]) => {
    if (RELATIONS[name]?.[k]) { const r = related(name, row, k); return !!r && match(RELATIONS[name][k][0], r, v); }
    return cmp(row[k] ?? null, v);
  });
  const shape = (name, row, spec) => {
    if (!row) return null;
    const out = spec ? {} : { ...row };
    Object.entries(spec || {}).forEach(([k, v]) => {
      if (RELATIONS[name]?.[k]) { const r = related(name, row, k); out[k] = r ? shape(RELATIONS[name][k][0], r, v.select) : null; } else out[k] = row[k] ?? null;
    });
    return out;
  };
  const read = (name, row, { select, include } = {}) => {
    if (!row) return null;
    if (select) return shape(name, row, select);
    const out = { ...row };
    Object.entries(include || {}).forEach(([k, v]) => { const r = related(name, row, k); out[k] = r ? shape(RELATIONS[name][k][0], r, v.select) : null; });
    return out;
  };
  const dup = () => Object.assign(new Error('duplicado'), { code: 'P2002' });
  const sorted = (rows, orderBy) => {
    if (!orderBy) return rows;
    const [[field, dir]] = Object.entries(orderBy);
    return [...rows].sort((a, b) => (a[field] < b[field] ? -1 : a[field] > b[field] ? 1 : 0) * (dir === 'desc' ? -1 : 1));
  };
  const model = (name) => ({
    findUnique: async (args) => read(name, tables[name].find((r) => match(name, r, args.where)), args),
    findFirst: async (args = {}) => read(name, sorted(tables[name].filter((r) => match(name, r, args.where)), args.orderBy)[0], args),
    findMany: async (args = {}) => sorted(tables[name].filter((r) => match(name, r, args.where)), args.orderBy).map((r) => read(name, r, args)),
    count: async ({ where } = {}) => tables[name].filter((r) => match(name, r, where)).length,
    create: async ({ data }) => {
      if (name === 'userDevice' && tables.userDevice.some((d) => d.userId === data.userId && d.deviceId === data.deviceId)) throw dup();
      const row = { id: `${name}${++seq}`, createdAt: new Date(Date.now() + seq), ...data };
      tables[name].push(row);
      return { ...row };
    },
    update: async ({ where, data }) => {
      const row = tables[name].find((r) => match(name, r, where));
      if (!row) throw new Error(`${name} não encontrado`);
      Object.assign(row, data);
      return { ...row };
    },
    updateMany: async ({ where, data }) => {
      const rows = tables[name].filter((r) => match(name, r, where));
      rows.forEach((r) => Object.assign(r, data));
      return { count: rows.length };
    },
  });
  const prisma = { tables };
  Object.keys(tables).forEach((name) => { prisma[name] = model(name); });
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/shared/utils/notifier', () => ({
  notifyChurch: jest.fn(async () => {}), notifyUser: jest.fn(async () => {}), notifyUsers: jest.fn(async () => {}), preview: (t) => t,
}));
jest.mock('../src/modules/points/points.service', () => {
  const real = jest.requireActual('../src/modules/points/points.service');
  return {
    ...real,
    award: jest.fn(async ({ action }) => ({ points: real.RULES[action].points })),
    revoke: jest.fn(async () => {}),
  };
});

const { getPrismaClient } = require('../src/config/database');
const { notifyUser } = require('../src/shared/utils/notifier');
const points = require('../src/modules/points/points.service');
const tree = require('../src/modules/tree/tree.service');

const { tables } = getPrismaClient();
const member = (id, name, extra = {}) => ({
  id, name, email: `${id}@gmail.com`, gender: null, profileImage: null, churchId: 'c1', status: 'active', role: 'member', treeOrigin: null, ...extra,
});
const reset = () => {
  Object.keys(tables).forEach((k) => { tables[k].length = 0; });
  tables.church.push({ id: 'c1', leaderID: 'lider', inviteCode: 'CODIGO123456' });
  tables.rollCall.push({ id: 'culto1', churchId: 'c1' });
  tables.user.push(
    member('lider', 'Wagner Gois', { role: 'leader', gender: 'masculino' }),
    member('ana', 'Ana Souza', { gender: 'feminino' }),
    member('joao', 'João Pedro', { gender: 'masculino' }),
    member('bia', 'Bia Lima', { gender: 'feminino' }),
    member('pai', 'Pai de Alguém', { role: 'guardian' }),
  );
  notifyUser.mockClear();
  points.award.mockClear();
  points.revoke.mockClear();
};
const user = (id) => tables.user.find((u) => u.id === id);
const signUp = (id, name, extra = {}) => { const u = member(id, name, extra); tables.user.push(u); return u; };
const cameToCulto = (id) => tables.rollCallPresence.push({ id: `p-${id}`, rollCallId: 'culto1', userId: id });

beforeEach(reset);

describe('Quem te trouxe? (escolha no app)', () => {
  test('escolho quem me trouxe → a pessoa confirma → aparece nas duas árvores', async () => {
    const res = await tree.choose(user('joao'), { type: 'pessoa', userId: 'ana' });
    expect(res.pending.person.name).toBe('Ana Souza');
    // A Ana recebe "Você trouxe o João?" no celular
    expect(notifyUser).toHaveBeenCalledWith('ana', expect.objectContaining({ title: 'Você trouxe o João?', push: true, linkType: 'tree' }));
    // Antes do Sim, a árvore da Ana não tem o fruto
    expect((await tree.profile(user('ana'), 'ana')).total).toBe(0);
    const pedido = await tree.state(user('ana'));
    expect(pedido.requests).toEqual([expect.objectContaining({ person: expect.objectContaining({ name: 'João Pedro' }) })]);

    expect(await tree.answer(user('ana'), pedido.requests[0].id, true)).toEqual({ confirmed: true, golden: false });
    const daAna = await tree.profile(user('joao'), 'ana');
    expect(daAna.total).toBe(1);
    expect(daAna.fruits[0]).toMatchObject({ gone: false, golden: false, person: { name: 'João Pedro' } });
    expect(daAna.level).toMatchObject({ name: 'Broto', next: { name: 'Árvore jovem', missing: 2 } });
    const doJoao = await tree.profile(user('ana'), 'joao');
    expect(doJoao.root).toEqual({ type: 'pessoa', person: expect.objectContaining({ name: 'Ana Souza' }) });
  });

  test('"Não": nada aparece para ninguém e a pessoa pode escolher de novo', async () => {
    await tree.choose(user('joao'), { type: 'pessoa', userId: 'ana' });
    const [pedido] = (await tree.state(user('ana'))).requests;
    expect(await tree.answer(user('ana'), pedido.id, false)).toEqual({ confirmed: false });
    expect((await tree.profile(user('ana'), 'ana')).total).toBe(0);
    expect((await tree.profile(user('ana'), 'joao')).root).toBeNull();
    const joao = await tree.state(user('joao'));
    expect(joao).toMatchObject({ asks: true, root: null });
    // Escolhe outra pessoa
    await tree.choose(user('joao'), { type: 'pessoa', userId: 'bia' });
    expect((await tree.state(user('bia'))).requests).toHaveLength(1);
  });

  test('sozinho, família ou outra pessoa: fica no perfil e não pede confirmação', async () => {
    await tree.choose(user('bia'), { type: 'familia' });
    expect(user('bia').treeOrigin).toBe('familia');
    expect((await tree.profile(user('ana'), 'bia')).root).toEqual({ type: 'familia', label: 'Veio com a família' });
    expect(notifyUser).not.toHaveBeenCalled();
  });

  test('ninguém escolhe como raiz um fruto seu (sem ciclo)', async () => {
    await tree.choose(user('joao'), { type: 'pessoa', userId: 'ana' });
    await tree.answer(user('ana'), (await tree.state(user('ana'))).requests[0].id, true);
    await expect(tree.choose(user('ana'), { type: 'pessoa', userId: 'joao' })).rejects.toThrow('fruto da sua árvore');
  });

  test('busca sem acento, sem a própria pessoa e sem responsáveis', async () => {
    const found = await tree.people(user('ana'), 'joao');
    expect(found.map((p) => p.name)).toEqual(['João Pedro']);
    expect((await tree.people(user('ana'), 'ana'))).toEqual([]);
    expect((await tree.people(user('ana'), 'pai'))).toEqual([]);
  });
});

describe('Link pessoal (QR)', () => {
  test('cadastro pelo QR de um jovem: o fruto nasce sozinho, sem confirmação', async () => {
    const path = (await tree.state(user('ana'))).invite;
    expect(path).toBe('/convite/CODIGO123456?por=ana');
    signUp('caio', 'Caio Rocha');
    await tree.onInviteSignup({ childId: 'caio', inviterId: 'ana', deviceId: 'aparelho-do-caio' });
    expect(user('caio').treeOrigin).toBe('pessoa');
    expect(notifyUser).toHaveBeenCalledWith('ana', expect.objectContaining({ title: 'Nasceu um fruto na sua árvore 🌱', push: true }));
    const daAna = await tree.profile(user('ana'), 'ana');
    expect(daAna.total).toBe(1);
    expect(daAna.fruits[0].person.name).toBe('Caio Rocha');
    // O Caio não precisa responder "Quem te trouxe?"
    expect((await tree.state(user('caio'))).asks).toBe(false);
  });

  test('conta repetida no mesmo celular não vira fruto', async () => {
    await tree.state(user('ana'), 'celular-da-ana-123');
    signUp('ana2', 'Ana Falsa');
    await tree.onInviteSignup({ childId: 'ana2', inviterId: 'ana', deviceId: 'celular-da-ana-123' });
    expect((await tree.profile(user('ana'), 'ana')).total).toBe(0);
    expect(tables.treeLink[0]).toMatchObject({ status: 'blocked', blockReason: 'mesmo aparelho de outra conta' });
    expect(notifyUser).not.toHaveBeenCalled();
  });

  test('mesmo e-mail disfarçado (pontinhos e +) não vira fruto', async () => {
    signUp('fake', 'Fake', { email: 'a.na+2@gmail.com' });
    await tree.onInviteSignup({ childId: 'fake', inviterId: 'joao', deviceId: 'outro-aparelho-1' });
    expect(tables.treeLink[0].status).toBe('blocked');
    expect(tree.emailKey('A.Na+teste@GoogleMail.com')).toBe('ana@gmail.com');
  });

  test('a liderança libera um fruto barrado por engano', async () => {
    await tree.state(user('ana'), 'celular-da-ana-123');
    signUp('amigo', 'Amigo da Ana');
    await tree.onInviteSignup({ childId: 'amigo', inviterId: 'ana', deviceId: 'celular-da-ana-123' });
    const { blocked } = await tree.church(user('lider'));
    expect(blocked).toHaveLength(1);
    await tree.release(user('lider'), blocked[0].id);
    expect((await tree.profile(user('ana'), 'ana')).total).toBe(1);
  });
});

describe('Fruto dourado e pontos', () => {
  test('o convidado faz check-in: fruto dourado + pontos + selo do 1º fruto', async () => {
    signUp('caio', 'Caio Rocha');
    await tree.onInviteSignup({ childId: 'caio', inviterId: 'ana', deviceId: 'aparelho-do-caio' });
    expect(points.award).not.toHaveBeenCalled();
    cameToCulto('caio');
    const res = await tree.onPresence('caio');
    expect(res).toMatchObject({ points: 40, seal: 'Primeiro fruto' });
    expect(points.award).toHaveBeenCalledWith(expect.objectContaining({ userId: 'ana', action: 'fruto_dourado' }));
    expect(points.award).toHaveBeenCalledWith(expect.objectContaining({ userId: 'ana', action: 'fruto_1', refId: 'ana:fruto_1' }));
    expect(notifyUser).toHaveBeenLastCalledWith('ana', expect.objectContaining({ title: 'Fruto dourado! ✨', body: 'Caio veio ao culto. +40 pontos. Selo: Primeiro fruto.' }));
    const daAna = await tree.profile(user('ana'), 'ana');
    expect(daAna).toMatchObject({ golden: 1, seals: ['Primeiro fruto'] });
    expect(daAna.fruits[0].golden).toBe(true);
    // Outro check-in não dá pontos de novo
    points.award.mockClear();
    expect(await tree.onPresence('caio')).toBeNull();
    expect(points.award).not.toHaveBeenCalled();
  });

  test('quem já tinha vindo ao culto fica dourado no momento do Sim', async () => {
    cameToCulto('joao');
    await tree.choose(user('joao'), { type: 'pessoa', userId: 'ana' });
    const res = await tree.answer(user('ana'), (await tree.state(user('ana'))).requests[0].id, true);
    expect(res).toEqual({ confirmed: true, golden: true });
  });

  test('a liderança remove um fruto falso: some e os pontos saem', async () => {
    signUp('caio', 'Caio Rocha');
    const link = await tree.onInviteSignup({ childId: 'caio', inviterId: 'ana', deviceId: 'aparelho-do-caio' });
    cameToCulto('caio');
    await tree.onPresence('caio');
    await tree.remove(user('lider'), link.id);
    expect((await tree.profile(user('ana'), 'ana')).total).toBe(0);
    expect(points.revoke).toHaveBeenCalledWith({ userId: 'ana', action: 'fruto_dourado', refId: link.id });
    expect(points.revoke).toHaveBeenCalledWith({ userId: 'ana', action: 'fruto_1', refId: 'ana:fruto_1' });
    await expect(tree.remove(user('ana'), link.id)).rejects.toThrow('só para a liderança');
  });
});

describe('Quem sai, menores e gerações', () => {
  test('a pessoa apaga a conta: o nome some e a contagem fica', async () => {
    signUp('caio', 'Caio Rocha');
    await tree.onInviteSignup({ childId: 'caio', inviterId: 'ana', deviceId: 'aparelho-do-caio' });
    // O banco faz isto ao apagar a conta (onDelete: SetNull)
    tables.user.splice(tables.user.findIndex((u) => u.id === 'caio'), 1);
    tables.treeLink.forEach((l) => { if (l.childId === 'caio') l.childId = null; });
    const daAna = await tree.profile(user('ana'), 'ana');
    expect(daAna.total).toBe(1);
    expect(daAna.fruits[0]).toEqual(expect.objectContaining({ gone: true }));
    expect(daAna.fruits[0].person).toBeUndefined();
  });

  test('quem sai da igreja também vira "um fruto"', async () => {
    signUp('caio', 'Caio Rocha');
    await tree.onInviteSignup({ childId: 'caio', inviterId: 'ana', deviceId: 'aparelho-do-caio' });
    user('caio').churchId = null;
    const daAna = await tree.profile(user('ana'), 'ana');
    expect(daAna).toMatchObject({ total: 1, fruits: [expect.objectContaining({ gone: true })] });
  });

  test('menor à espera dos pais ainda não aparece nem conta', async () => {
    signUp('leo', 'Léo Menor', { status: 'pending_authorization' });
    tables.treeLink.push({ id: 'l-leo', source: 'choice', status: 'confirmed', churchId: 'c1', childId: 'leo', parentId: 'ana', confirmedAt: new Date(), goldenAt: null });
    expect((await tree.profile(user('ana'), 'ana')).total).toBe(0);
    user('leo').status = 'active';
    expect((await tree.profile(user('ana'), 'ana')).total).toBe(1);
  });

  test('o fruto que traz alguém vira galho: conta no alcance, não nos pontos nem no nível', async () => {
    signUp('caio', 'Caio Rocha');
    await tree.onInviteSignup({ childId: 'caio', inviterId: 'ana', deviceId: 'aparelho-1-caio' });
    signUp('duda', 'Duda Alves');
    await tree.onInviteSignup({ childId: 'duda', inviterId: 'caio', deviceId: 'aparelho-2-duda' });
    signUp('eli', 'Eli Costa');
    await tree.onInviteSignup({ childId: 'eli', inviterId: 'duda', deviceId: 'aparelho-3-eli' });
    const daAna = await tree.profile(user('ana'), 'ana');
    expect(daAna).toMatchObject({ total: 1, reach: 3, level: { name: 'Broto' } });
    expect(daAna.fruits[0].children).toEqual([expect.objectContaining({ person: expect.objectContaining({ name: 'Duda Alves' }) })]);
    expect((await tree.profile(user('ana'), 'duda')).root.person.name).toBe('Caio Rocha');
  });

  test('níveis: Semente 0, Broto 1, Árvore jovem 3, frutífera 5, grande 10, Floresta 25', () => {
    expect([0, 1, 3, 5, 10, 25].map((n) => tree.levelOf(n).name))
      .toEqual(['Semente', 'Broto', 'Árvore jovem', 'Árvore frutífera', 'Árvore grande', 'Floresta']);
    expect(tree.levelOf(4).next).toEqual({ name: 'Árvore frutífera', missing: 1 });
    expect(tree.levelOf(30).next).toBeNull();
  });
});

describe('Árvore da igreja (liderança)', () => {
  test('mostra quem traz, quem está sozinho e quem mais deu fruto no mês', async () => {
    signUp('caio', 'Caio Rocha');
    await tree.onInviteSignup({ childId: 'caio', inviterId: 'ana', deviceId: 'aparelho-1-caio' });
    await tree.choose(user('bia'), { type: 'sozinho' });
    const view = await tree.church(user('lider'));
    expect(view.roots).toEqual([expect.objectContaining({ person: expect.objectContaining({ name: 'Ana Souza' }), total: 1 })]);
    expect(view.roots[0].children[0].person.name).toBe('Caio Rocha');
    expect(view.alone.map((a) => `${a.person.name}: ${a.answer}`)).toEqual(expect.arrayContaining([
      'Bia Lima: Veio sozinho(a)', 'João Pedro: Ainda não respondeu',
    ]));
    expect(view.alone.map((a) => a.person.name)).not.toContain('Pai de Alguém');
    expect(view.top).toEqual([expect.objectContaining({ person: expect.objectContaining({ name: 'Ana Souza' }), fruits: 1 })]);
  });

  test('só a liderança abre a árvore da igreja', async () => {
    await expect(tree.church(user('ana'))).rejects.toThrow('só para a liderança');
  });
});
