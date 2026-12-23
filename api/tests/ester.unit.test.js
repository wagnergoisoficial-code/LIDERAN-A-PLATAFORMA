// Projeto Ester, masculino/feminino, posts em nome do setor e zerar os pontos
jest.mock('../src/config/database', () => {
  const db = { church: { id: 'c1', leaderID: 'lider' }, updates: [], deleted: [] };
  const prisma = {
    db,
    church: { findUnique: async () => ({ ...db.church }) },
    user: {
      update: async (args) => { db.updates.push(args); return {}; },
      findUnique: async () => ({ cargoTitle: null, cargoTitles: null }),
      findMany: async () => [],
    },
    pointEvent: {
      deleteMany: async (args) => { db.deleted.push(args); return { count: 42 }; },
    },
  };
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/shared/utils/notifier', () => ({
  notifyChurch: jest.fn(async () => {}), notifyUser: jest.fn(async () => {}), notifyUsers: jest.fn(async () => {}), preview: (t) => t,
}));

const { getPrismaClient } = require('../src/config/database');
const { notifyChurch } = require('../src/shared/utils/notifier');
const points = require('../src/modules/points/points.service');
const { normalizeGender } = require('../src/shared/utils/gender.util');
const cargoTitles = require('../src/modules/cargos/cargo-title.service');
const PostService = require('../src/modules/posts/services/PostService');
const CreatePostDto = require('../src/modules/posts/dtos/CreatePostDto');
const RegisterMemberDto = require('../src/modules/auth/dtos/RegisterMemberDto');

const db = getPrismaClient().db;
const lider = { id: 'lider', name: 'Wagner', churchId: 'c1', role: 'leader' };
const vice = { id: 'vice', name: 'Vice', churchId: 'c1', role: 'member', cargo: 'vice_lider' };
const sec = { id: 'sec', name: 'Ana', churchId: 'c1', role: 'member', cargo: 'secretario' };
const dani = { id: 'dani', name: 'Dani', churchId: 'c1', role: 'member', cargo: 'ester', gender: 'feminino' };
const bia = { id: 'bia', name: 'Bia', churchId: 'c1', role: 'member', gender: 'feminino' };
const caio = { id: 'caio', name: 'Caio', churchId: 'c1', role: 'member', gender: 'masculino' };

beforeEach(() => {
  db.updates = []; db.deleted = [];
  notifyChurch.mockClear();
  jest.restoreAllMocks();
});

describe('masculino ou feminino', () => {
  test('aceita as duas respostas e recusa o resto', () => {
    expect(normalizeGender(' Feminino ')).toBe('feminino');
    expect(normalizeGender('masculino')).toBe('masculino');
    expect(normalizeGender('')).toBeNull();
    expect(() => normalizeGender('', { required: true })).toThrow('Escolha masculino ou feminino');
    expect(() => normalizeGender('outro')).toThrow('Escolha masculino ou feminino');
  });
  test('o cadastro pelo convite guarda a resposta', () => {
    const dto = new RegisterMemberDto({ name: 'Bia Lima', email: 'bia@t.com', password: 'Senha123!', confirmPassword: 'Senha123!', birthDate: '2000-05-01', churchId: 'c1', gender: 'Feminino' });
    dto.validate();
    expect(dto.gender).toBe('feminino');
    const bad = new RegisterMemberDto({ name: 'Bia Lima', email: 'bia@t.com', password: 'Senha123!', confirmPassword: 'Senha123!', birthDate: '2000-05-01', churchId: 'c1', gender: 'x' });
    expect(() => bad.validate()).toThrow('Escolha masculino ou feminino');
  });
});

describe('cargo do Projeto Ester', () => {
  test('uma menina pede; um menino não', async () => {
    await expect(cargoTitles.requestTitle(bia, 'ester_coord', { notify: false })).resolves.toEqual({ cargoRequest: 'ester_coord' });
    await expect(cargoTitles.requestTitle(caio, 'ester_aux', { notify: false })).rejects.toThrow('só para as meninas');
    await expect(cargoTitles.requestTitle(bia, 'conselheira', { notify: false })).resolves.toEqual({ cargoRequest: 'conselheira' });
  });
});

describe('post em nome do setor', () => {
  const repo = { create: jest.fn(async (data) => ({ id: 'p1', ...data })) };
  const service = new PostService(repo, {});
  const dto = (data) => { const d = new CreatePostDto({ userId: 'x', content: 'Sábado tem encontro das meninas!', ...data }); d.validate(); return d; };

  beforeEach(() => {
    repo.create.mockClear();
    jest.spyOn(points, 'award').mockResolvedValue({ points: 3 });
  });

  test('a coordenadora posta como Projeto Ester: aviso com o nome do setor e sem pontos', async () => {
    const post = await service.createPost(dto({ sector: 'ester' }), dani);
    expect(post.sector).toBe('ester');
    expect(notifyChurch).toHaveBeenCalledWith('c1', 'dani', expect.objectContaining({ title: 'Projeto Ester publicou no feed' }));
    expect(points.award).not.toHaveBeenCalled();
  });

  test('quem não é do setor não posta em nome dele', async () => {
    await expect(service.createPost(dto({ sector: 'ester' }), bia)).rejects.toThrow('Só quem é do setor Projeto Ester');
    await expect(service.createPost(dto({ sector: 'lideranca' }), vice)).rejects.toThrow('Só quem é do setor Liderança');
    await expect(service.createPost(dto({ sector: 'secretaria' }), sec)).resolves.toMatchObject({ sector: 'secretaria' });
    await expect(service.createPost(dto({ sector: 'secretaria' }), vice)).resolves.toMatchObject({ sector: 'secretaria' });
    await expect(service.createPost(dto({ sector: 'vertice' }), lider)).resolves.toMatchObject({ sector: 'vertice' });
    await expect(service.createPost(dto({ sector: 'lideranca' }), lider)).resolves.toMatchObject({ sector: 'lideranca' });
  });

  test('setor desconhecido é recusado; post normal continua com pontos', async () => {
    expect(() => dto({ sector: 'tesouraria' })).toThrow('Setor inválido');
    const post = await service.createPost(dto({}), bia);
    expect(post.sector).toBeUndefined();
    expect(points.award).toHaveBeenCalledWith(expect.objectContaining({ action: 'publicacao' }));
  });
});

describe('zerar os pontos', () => {
  test('só o líder, escrevendo ZERAR, apaga os pontos da comunidade', async () => {
    await expect(points.reset(vice, 'ZERAR')).rejects.toThrow('Só o líder');
    await expect(points.reset(lider, 'zera')).rejects.toThrow('escreva ZERAR');
    expect(db.deleted).toHaveLength(0);
    await expect(points.reset(lider, ' zerar ')).resolves.toEqual({ deleted: 42, pairs: 0 });
    expect(db.deleted).toEqual([{ where: { churchId: 'c1' } }]);
  });
});

describe('posts dos setores no topo do feed', () => {
  test('ficam no topo por 7 dias, como os da liderança', () => {
    const PostRepository = require('../src/modules/posts/repositories/PostRepository');
    const repo = new PostRepository();
    const { OR } = repo.topWhere(['lider']);
    const sector = OR.find((rule) => rule.sector);
    expect(sector.sector).toEqual({ not: null });
    const days = (Date.now() - sector.createdAt.gte.getTime()) / (24 * 60 * 60 * 1000);
    expect(Math.round(days)).toBe(7);
  });
});

describe('zerar também os testes da Chama Viva', () => {
  test('com a opção: apaga duplas, dias e missões da comunidade; sem a opção: só os pontos', async () => {
    const prismaMock = getPrismaClient();
    const calls = [];
    prismaMock.flameDay = { deleteMany: async (a) => { calls.push(['dias', a]); return { count: 9 }; } };
    prismaMock.flamePair = { deleteMany: async (a) => { calls.push(['duplas', a]); return { count: 3 }; } };
    prismaMock.flameMission = { deleteMany: async (a) => { calls.push(['missões', a]); return { count: 20 }; } };
    await expect(points.reset(lider, 'ZERAR')).resolves.toEqual({ deleted: 42, pairs: 0 });
    expect(calls).toEqual([]);
    await expect(points.reset(lider, 'ZERAR', { flame: true })).resolves.toEqual({ deleted: 42, pairs: 3 });
    expect(calls).toEqual([
      ['dias', { where: { pair: { churchId: 'c1' } } }],
      ['duplas', { where: { churchId: 'c1' } }],
      ['missões', { where: { user: { churchId: 'c1' } } }],
    ]);
    await expect(points.reset(vice, 'ZERAR', { flame: true })).rejects.toThrow('Só o líder');
  });
});
