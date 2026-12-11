// Etapa 3 da interação: pergunta do dia, palavra-código da live e oração anônima
jest.mock('../src/config/database', () => {
  const db = { church: { id: 'c1', leaderID: 'lider' }, questions: [], answers: [], lives: [], claims: [] };
  const dup = () => Object.assign(new Error('duplicado'), { code: 'P2002' });
  const count = (q) => ({ ...q, _count: { answers: db.answers.filter((a) => a.questionId === q.id).length } });
  const prisma = {
    db,
    church: { findUnique: async () => ({ ...db.church }) },
    congregation: {
      findMany: async () => [{ id: 'chi', name: 'UMADBRÁS Chicopee' }, { id: 'sede', name: 'UMADBRÁS Sede' }, { id: 'wtb', name: 'UMADBRÁS Waterbury' }],
    },
    dailyQuestion: {
      findUnique: async ({ where, include }) => {
        const q = where.id
          ? db.questions.find((x) => x.id === where.id)
          : db.questions.find((x) => x.churchId === where.churchId_day.churchId && x.day === where.churchId_day.day);
        if (!q) return null;
        return include ? count(q) : { ...q };
      },
      findMany: async ({ where }) => db.questions
        .filter((q) => q.churchId === where.churchId && q.day >= where.day.gte && (q.day === where.OR[0].day || q.createdById))
        .sort((a, b) => a.day.localeCompare(b.day)).map(count),
      create: async ({ data, include }) => {
        if (db.questions.some((q) => q.churchId === data.churchId && q.day === data.day)) throw dup();
        const q = { id: `q${db.questions.length + 1}`, createdById: null, ...data };
        db.questions.push(q);
        return include ? count(q) : { ...q };
      },
      update: async ({ where, data, include }) => {
        const q = Object.assign(db.questions.find((x) => x.id === where.id), data);
        return include ? count(q) : { ...q };
      },
      delete: async ({ where }) => { db.questions = db.questions.filter((q) => q.id !== where.id); },
    },
    dailyAnswer: {
      findMany: async ({ where }) => db.answers.filter((a) => a.questionId === where.questionId),
      create: async ({ data }) => {
        if (db.answers.some((a) => a.questionId === data.questionId && a.userId === data.userId)) throw dup();
        db.answers.push({ ...data });
      },
    },
    liveCode: {
      findFirst: async ({ where }) => {
        const list = db.lives.filter((l) => l.churchId === where.churchId && l.expiresAt > where.expiresAt.gt);
        const l = list[list.length - 1];
        return l ? { ...l, _count: { claims: db.claims.filter((c) => c.liveCodeId === l.id).length } } : null;
      },
      findUnique: async ({ where }) => db.lives.find((l) => l.id === where.id) || null,
      updateMany: async ({ where, data }) => {
        db.lives.filter((l) => l.churchId === where.churchId && l.expiresAt > where.expiresAt.gt).forEach((l) => Object.assign(l, data));
      },
      update: async ({ where, data }) => Object.assign(db.lives.find((l) => l.id === where.id), data),
      create: async ({ data }) => {
        const l = { id: `l${db.lives.length + 1}`, createdAt: new Date(), ...data };
        db.lives.push(l);
        return { ...l, _count: { claims: 0 } };
      },
    },
    liveCodeClaim: {
      findUnique: async ({ where }) => db.claims.find((c) => c.liveCodeId === where.liveCodeId_userId.liveCodeId && c.userId === where.liveCodeId_userId.userId) || null,
      create: async ({ data }) => {
        if (db.claims.some((c) => c.liveCodeId === data.liveCodeId && c.userId === data.userId)) throw dup();
        db.claims.push({ ...data });
      },
    },
  };
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/shared/utils/notifier', () => ({
  notifyChurch: jest.fn(async () => {}), notifyUser: jest.fn(async () => {}), notifyUsers: jest.fn(async () => {}), preview: (t) => t,
}));
jest.mock('../src/modules/points/points.service', () => {
  const real = jest.requireActual('../src/modules/points/points.service');
  return { ...real, award: jest.fn(async ({ action }) => ({ points: real.RULES[action].points })) };
});

const { getPrismaClient } = require('../src/config/database');
const { notifyChurch } = require('../src/shared/utils/notifier');
const points = require('../src/modules/points/points.service');
const { getChapter } = require('../src/modules/bible/bible-text');
const { QUIZ, GROUP, BANK } = require('../src/modules/engage/question-bank');
const daily = require('../src/modules/engage/daily-question.service');
const live = require('../src/modules/engage/live-code.service');
const PrayerController = require('../src/modules/prayers/controllers/PrayerController');
const PrayerService = require('../src/modules/prayers/services/PrayerService');

const db = getPrismaClient().db;
// 11 de dezembro de 2026, 10h em Connecticut
const NOW = new Date(Date.UTC(2026, 11, 11, 15));
const ana = { id: 'ana', name: 'Ana', churchId: 'c1', congregationId: 'sede', role: 'member' };
const bia = { id: 'bia', name: 'Bia', churchId: 'c1', congregationId: 'wtb', role: 'member' };
const caio = { id: 'caio', name: 'Caio', churchId: 'c1', congregationId: 'wtb', role: 'member' };
const vertice = { id: 'vt', name: 'Vértice', churchId: 'c1', role: 'member', cargo: 'vertice' };
const lider = { id: 'lider', name: 'Wagner', churchId: 'c1', role: 'leader' };
const vice = { id: 'vice', name: 'Vice', churchId: 'c1', role: 'member', cargo: 'vice_lider' };

beforeEach(() => {
  db.questions = []; db.answers = []; db.lives = []; db.claims = [];
  points.award.mockClear();
  notifyChurch.mockClear();
});

describe('banco de perguntas', () => {
  test('cada resposta de Bíblia está no versículo indicado (Bíblia Livre, a do app)', () => {
    for (const item of QUIZ) {
      const [book, chapter, verse] = item.ref;
      const text = getChapter(book, chapter)?.verses.find((v) => v.verse === verse)?.text || '';
      expect({ q: item.q, ok: text.includes(item.proof) }).toEqual({ q: item.q, ok: true });
      expect(item.o[item.a]).toBeTruthy();
    }
  });
  test('todas as perguntas têm 2 a 4 respostas diferentes e o banco usa todas', () => {
    for (const item of [...QUIZ, ...GROUP]) {
      expect(item.o.length).toBeGreaterThanOrEqual(2);
      expect(item.o.length).toBeLessThanOrEqual(4);
      expect(new Set(item.o).size).toBe(item.o.length);
    }
    expect(BANK).toHaveLength(QUIZ.length + GROUP.length);
    // A mesma data dá sempre a mesma pergunta; dias seguidos não repetem
    expect(daily.fromBank('2026-12-11')).toBe(daily.fromBank('2026-12-11'));
    expect(daily.fromBank('2026-12-11')).not.toBe(daily.fromBank('2026-12-12'));
  });
});

describe('pergunta do dia', () => {
  test('antes de responder não mostra o resultado nem a resposta certa', async () => {
    const q = await daily.today(ana, NOW);
    expect(q.day).toBe('2026-12-11');
    expect(q.question).toBe(daily.fromBank('2026-12-11').q);
    expect(q.myAnswer).toBeNull();
    expect(q).not.toHaveProperty('counts');
    expect(q).not.toHaveProperty('correctIndex');
  });

  test('responder dá 3 pontos uma vez e mostra o resultado por igreja', async () => {
    const first = await daily.answer(ana, 1, NOW);
    expect(first.points).toBe(3);
    expect(points.award).toHaveBeenCalledWith(expect.objectContaining({ userId: 'ana', action: 'pergunta', refId: first.id }));
    await daily.answer(bia, 0, NOW);
    const again = await daily.answer(ana, 0, NOW);
    expect(again.points).toBe(0);
    expect(again.myAnswer).toBe(1); // fica a primeira resposta
    expect(again.counts.reduce((a, b) => a + b, 0)).toBe(2);
    expect(again.byCongregation.map((c) => [c.name, c.count])).toEqual([['UMADBRÁS Sede', 1], ['UMADBRÁS Waterbury', 1], ['UMADBRÁS Chicopee', 0]]);
    expect(points.award).toHaveBeenCalledTimes(2);
  });

  test('pergunta de Bíblia: depois de responder mostra a certa e o versículo', async () => {
    const day = '2026-12-11';
    db.questions.push({ id: 'qq', churchId: 'c1', day, question: 'Quem construiu a arca?', options: JSON.stringify(['Moisés', 'Noé']), answerIndex: 1, reference: 'GEN 6:13' });
    const r = await daily.answer(ana, 0, NOW);
    expect(r.correctIndex).toBe(1);
    expect(r.verse.label).toBe('Gênesis 6:13');
    expect(r.verse.text).toContain('Noé');
  });

  test('resposta fora da lista é recusada', async () => {
    await expect(daily.answer(ana, 7, NOW)).rejects.toThrow('Escolha uma das respostas');
    await expect(daily.answer(ana, 'x', NOW)).rejects.toThrow('Escolha uma das respostas');
  });

  test('o Vértice e o líder agendam; um jovem e o vice não', async () => {
    const saved = await daily.schedule(vertice, { day: '2026-12-12', question: 'Qual música marcou seu ano?', options: ['Uma', 'Outra'] }, NOW);
    expect(saved).toMatchObject({ day: '2026-12-12', isAuto: false, answerIndex: null });
    await expect(daily.schedule(lider, { question: 'Pergunta de hoje?', options: ['Sim', 'Não'], answerIndex: 0 }, NOW)).resolves.toMatchObject({ day: '2026-12-11', answerIndex: 0 });
    await expect(daily.schedule(ana, { question: 'Posso?', options: ['a', 'b'] }, NOW)).rejects.toThrow('Só o Vértice e a liderança');
    await expect(daily.schedule(vice, { question: 'Posso?', options: ['a', 'b'] }, NOW)).rejects.toThrow('Só o Vértice e a liderança');
  });

  test('não troca a pergunta de um dia que já tem respostas e valida as datas e respostas', async () => {
    await daily.answer(ana, 0, NOW);
    await expect(daily.schedule(vertice, { question: 'Outra pergunta?', options: ['a', 'b'] }, NOW)).rejects.toThrow('já tem respostas');
    await expect(daily.schedule(vertice, { day: '2026-12-10', question: 'Ontem?', options: ['a', 'b'] }, NOW)).rejects.toThrow('ainda vai chegar');
    await expect(daily.schedule(vertice, { day: '2027-02-01', question: 'Longe demais?', options: ['a', 'b'] }, NOW)).rejects.toThrow('até 30 dias');
    await expect(daily.schedule(vertice, { day: '2026-12-13', question: 'Só uma?', options: ['a'] }, NOW)).rejects.toThrow('de 2 a 4');
    await expect(daily.schedule(vertice, { day: '2026-12-13', question: 'Iguais?', options: ['Sim', 'sim'] }, NOW)).rejects.toThrow('não podem ser iguais');
    await expect(daily.schedule(vertice, { day: '2026-12-13', question: 'Certa?', options: ['a', 'b'], answerIndex: 5 }, NOW)).rejects.toThrow('resposta certa');
  });

  test('a lista do Vértice mostra hoje e as agendadas; apagar só sem respostas', async () => {
    await daily.schedule(vertice, { day: '2026-12-14', question: 'Pergunta da segunda?', options: ['a', 'b'] }, NOW);
    const list = await daily.scheduled(vertice, NOW);
    expect(list.questions.map((q) => [q.day, q.isAuto])).toEqual([['2026-12-11', true], ['2026-12-14', false]]);
    await daily.answer(ana, 0, NOW);
    await expect(daily.remove(vertice, list.questions[0].id)).rejects.toThrow('já tem respostas');
    await daily.remove(vertice, list.questions[1].id);
    expect(db.questions.map((q) => q.day)).toEqual(['2026-12-11']);
  });
});

describe('palavra-código da live', () => {
  test('o Vértice cria, a comunidade é avisada e o jovem não vê a palavra', async () => {
    const made = await live.create(vertice, { code: ' Fé Viva! ', title: 'Culto de jovens', link: 'https://www.youtube.com/live/abc', hours: 2 }, NOW);
    expect(made.code).toBe('FEVIVA');
    expect(notifyChurch).toHaveBeenCalledWith('c1', 'vt', expect.objectContaining({ type: 'live', title: '🔴 Ao vivo: Culto de jovens', linkType: 'live' }));
    const seen = await live.active(ana, NOW);
    expect(seen).toMatchObject({ title: 'Culto de jovens', claimed: false, points: 10 });
    expect(seen).not.toHaveProperty('code');
    expect(await live.active(lider, NOW)).toMatchObject({ code: 'FEVIVA', claims: 0 });
  });

  test('palavra certa (sem acento e em minúsculas) dá 10 pontos uma vez; errada não', async () => {
    await live.create(lider, { code: 'Fé Viva' }, NOW);
    await expect(live.claim(ana, 'fe vida', NOW)).rejects.toThrow('Não é essa a palavra');
    const ok = await live.claim(ana, 'fé viva', NOW);
    expect(ok).toEqual({ claimed: true, already: false, points: 10 });
    expect(points.award).toHaveBeenCalledWith(expect.objectContaining({ userId: 'ana', action: 'live' }));
    expect(await live.claim(ana, 'FEVIVA', NOW)).toEqual({ claimed: true, already: true, points: 0 });
    expect((await live.active(ana, NOW)).claimed).toBe(true);
    expect((await live.active(lider, NOW)).claims).toBe(1);
  });

  test('depois do prazo ou encerrada, a palavra não vale; criar outra encerra a anterior', async () => {
    const first = await live.create(lider, { code: 'Primeira', hours: 1 }, NOW);
    await live.create(lider, { code: 'Segunda' }, NOW);
    await expect(live.claim(ana, 'primeira', NOW)).rejects.toThrow('Não é essa a palavra');
    expect(db.lives.find((l) => l.id === first.id).expiresAt.getTime()).toBe(NOW.getTime());
    const later = new Date(NOW.getTime() + 4 * 60 * 60 * 1000);
    await expect(live.claim(caio, 'segunda', later)).rejects.toThrow('Não há live');
    const third = await live.create(lider, { code: 'Terceira' }, later);
    await live.end(lider, third.id, later);
    expect(await live.active(ana, later)).toBeNull();
  });

  test('só o Vértice e a liderança criam; link só do YouTube; palavra curta é recusada', async () => {
    await expect(live.create(ana, { code: 'Teste' }, NOW)).rejects.toThrow('Só o Vértice e a liderança');
    await expect(live.create(lider, { code: 'ok' }, NOW)).rejects.toThrow('pelo menos 3 letras');
    await expect(live.create(lider, { code: 'Valida', link: 'https://site-estranho.com/live' }, NOW)).rejects.toThrow('YouTube');
    await expect(live.create(lider, { code: 'Valida', link: 'http://youtube.com/x' }, NOW)).rejects.toThrow('YouTube');
    await expect(live.create(lider, { code: 'Valida', hours: 24 }, NOW)).rejects.toThrow('de 1 a 12 horas');
  });
});

describe('oração anônima', () => {
  const controller = new PrayerController({});
  const request = { id: 'p1', title: 'Pela minha família', content: 'Orem por nós', anonymous: true, userId: 'ana', author: { name: 'Ana', profileImage: '/a.png' }, prayers: [] };

  test('os jovens não veem o nome; quem pediu, o líder e o vice veem', () => {
    expect(controller.format(request, bia)).toMatchObject({ anonymous: true, userId: null, authorName: null, authorProfileImage: null, isMine: false });
    expect(controller.format(request, vertice)).toMatchObject({ userId: null, authorName: null });
    expect(controller.format(request, ana)).toMatchObject({ userId: 'ana', authorName: 'Ana', isMine: true });
    expect(controller.format(request, lider)).toMatchObject({ userId: 'ana', authorName: 'Ana' });
    expect(controller.format(request, vice)).toMatchObject({ userId: 'ana', authorName: 'Ana' });
    expect(controller.format({ ...request, anonymous: false }, bia)).toMatchObject({ anonymous: false, authorName: 'Ana' });
  });

  test('o aviso para a comunidade não leva o nome', async () => {
    const repo = { create: jest.fn(async (data) => ({ id: 'p1', ...data, prayers: [] })) };
    const service = new PrayerService(repo);
    await service.create({ title: 'Pela minha família', content: 'Orem por nós', anonymous: true }, ana);
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ anonymous: true, userId: 'ana' }));
    expect(notifyChurch).toHaveBeenCalledWith('c1', 'ana', expect.objectContaining({ title: 'Novo pedido de oração (anônimo)' }));
    await service.create({ title: 'Emprego novo', content: 'Entrevista amanhã', anonymous: 'sim' }, ana);
    expect(repo.create).toHaveBeenLastCalledWith(expect.objectContaining({ anonymous: false }));
    expect(notifyChurch).toHaveBeenLastCalledWith('c1', 'ana', expect.objectContaining({ title: 'Ana pediu oração' }));
  });
});
