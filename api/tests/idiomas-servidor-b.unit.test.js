// Inglês do servidor: o que o banco guarda continua em português e cada um lê no seu idioma
// (pergunta e desafio do dia, aniversário, "Chamar" da Chama Viva, pontos, árvore, versículo do dia, tesouraria).
// As frases que este teste lê em inglês (as do dicionário de verdade são conferidas em idiomas.unit.test.js)
jest.mock('../src/shared/i18n/en.json', () => ({
  '🔥 Desafio do dia: {0}': '🔥 Daily Challenge: {0}',
  'Desafio': 'Challenge',
  'Mensagem pela Fourux': 'Message on Fourux',
  'Oração com cronômetro': 'Timed prayer',
  'Leitura da Bíblia': 'Bible reading',
  'Amanhã é aniversário de {0}! 🎂 Deixe sua mensagem de parabéns.': "Tomorrow is {0}'s birthday! 🎂 Leave a birthday message.",
  'Hoje é aniversário de {0}! 🎂 Deixe sua mensagem de parabéns.': "Today is {0}'s birthday! 🎂 Leave a birthday message.",
  'Faltam {0} horas': '{0} hours left',
  'Falta 1 hora': '1 hour left',
  'Falta menos de 1 hora': 'Less than 1 hour left',
  'Salva a chama! 🔥 {0} para a meia-noite. Faz a missão de hoje na Fourux (1 minuto) 🙏': "Save the flame! 🔥 {0} until midnight. Do today's mission on Fourux (1 minute) 🙏",
  'Desafio do dia': 'Daily Challenge',
  'Ler a Bíblia': 'Read the Bible',
  'Presença no culto': 'Attending a service',
  'Responder a pergunta do dia': 'Answer the Question of the Day',
  'Publicar no feed': 'Post on the feed',
  'Comentar ou orar pelo pedido de alguém': "Comment or pray for someone's request",
  'Curtir a publicação de alguém': "Like someone's post",
  'Postar um story': 'Post a story',
  'Missão do dia (publicar, curtir, story e Bíblia)': 'Mission of the day (post, like, story and Bible)',
  'Quiz da Bíblia (Jogos)': 'Bible Quiz (Games)',
  'Pontos': 'Points',
  'desafio': 'challenge',
  'Bíblia': 'Bible',
  'pergunta do dia': 'question of the day',
  'publicar': 'post',
  'comentar': 'comment',
  'curtir': 'like',
  'missão': 'mission',
  'Fez: {0}.': 'Done: {0}.',
  'Faltou: {0}.': 'Missed: {0}.',
  '🏁 Seu dia na Fourux: +{0} pontos': '🏁 Your day on Fourux: +{0} points',
  'Doação avisada pelo app{0}': 'Donation reported in the app{0}',
  'Semente': 'Seed',
  'Broto': 'Sprout',
  'Árvore jovem': 'Young tree',
  'Árvore frutífera': 'Fruitful tree',
  'O valor é diferente do comprovante': 'The amount is different from the receipt',
  'A tesouraria não confirmou a sua doação de {0}': 'The Treasury did not confirm your donation of {0}',
}));
jest.mock('../src/config/database', () => {
  const db = { questions: [], answers: [], challenges: [], entries: [], events: [], users: [], sent: [], saved: [] };
  const same = (row, { churchId_day: c }) => row.churchId === c.churchId && row.day === c.day;
  const prisma = {
    db,
    church: { findUnique: async () => ({ id: 'c1', leaderID: 'lider' }), findMany: async () => [{ id: 'c1' }] },
    congregation: { findMany: async () => [] },
    user: { findMany: async ({ where }) => db.users.filter((u) => !where.language || u.language === where.language), findUnique: async () => null },
    dailyQuestion: {
      findUnique: async ({ where }) => db.questions.find((q) => same(q, where)) || null,
      create: async ({ data }) => { const q = { id: `q${db.questions.length}`, createdById: null, ...data }; db.questions.push(q); return q; },
      findMany: async () => db.questions,
    },
    dailyAnswer: {
      findMany: async () => db.answers,
      create: async ({ data }) => { db.answers.push(data); return data; },
    },
    dailyChallenge: {
      findUnique: async ({ where }) => db.challenges.find((c) => same(c, where)) || null,
      create: async ({ data }) => { const c = { id: `d${db.challenges.length}`, createdById: null, pushedAt: null, remindedAt: null, ...data }; db.challenges.push(c); return c; },
      updateMany: async () => ({ count: 1 }),
      findMany: async () => db.challenges,
    },
    dailyChallengeEntry: { count: async () => 0, findMany: async () => [], findUnique: async () => null },
    pointEvent: {
      findMany: async () => db.events,
      aggregate: async () => ({ _sum: { points: 0 } }),
      groupBy: async () => [{ userId: 'ana', _sum: { points: 34 } }, { userId: 'joao', _sum: { points: 34 } }],
    },
    donationClaim: {
      findFirst: async () => ({ id: 'd1', status: 'pending', userId: 'joao', amountCents: 2550, campaignId: null, note: null }),
      updateMany: async ({ data }) => { db.saved.push(data); return { count: 1 }; },
    },
    notification: { createMany: async ({ data }) => { db.sent.push(...data); } },
  };
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/modules/push/push.service', () => ({ sendToUsers: jest.fn(async () => ({ sent: 0 })), urlFor: () => '/' }));

const { getPrismaClient } = require('../src/config/database');
const { inLang } = require('../src/shared/i18n');
const { getChapter } = require('../src/modules/bible/bible-text');
const questions = require('../src/modules/engage/question-bank');
const questionsEn = require('../src/modules/engage/question-bank.en');
const { BANK: CHALLENGES } = require('../src/modules/engage/challenge-bank');
const { BANK: CHALLENGES_EN } = require('../src/modules/engage/challenge-bank.en');
const daily = require('../src/modules/engage/daily-question.service');
const challenge = require('../src/modules/engage/challenge.service');
const points = require('../src/modules/points/points.service');
const day = require('../src/modules/points/day.service');
const flame = require('../src/modules/flame/flame.service');
const { storedNudge, nudgeText } = require('../src/modules/flame/nudge-text');
const { storedBirthday, postText } = require('../src/modules/posts/birthday-text');
const PostController = require('../src/modules/posts/controllers/PostController');
const PostService = require('../src/modules/posts/services/PostService');
const { claimDescription, rejectClaim } = require('../src/modules/treasury/treasury.service');
const tree = require('../src/modules/tree/tree.service');
const stories = require('../src/modules/stories/story.service');

const en = (fn) => inLang('en', fn);
const db = getPrismaClient().db;
const NOW = new Date('2026-12-11T15:00:00Z'); // 10h em Connecticut
const TODAY = '2026-12-11';
const ana = { id: 'ana', name: 'Ana', churchId: 'c1', role: 'member', status: 'active' };
const lider = { id: 'lider', name: 'Wagner', churchId: 'c1', role: 'leader' };
const PORTUGUESE = /[ãõçÃÕÇ]|\b(você|para|não|uma|dia)\b/;

beforeEach(() => { Object.values(db).forEach((list) => { list.length = 0; }); });

describe('banco de perguntas em inglês', () => {
  test('item a item: a mesma quantidade de respostas, todas diferentes, e na mesma ordem do banco', () => {
    for (const list of ['QUIZ', 'GROUP', 'BANK']) {
      expect(questionsEn[list]).toHaveLength(questions[list].length);
      questions[list].forEach((item, i) => {
        const english = questionsEn[list][i];
        expect({ q: english.q, n: english.o.length }).toEqual({ q: english.q, n: item.o.length });
        expect(new Set(english.o).size).toBe(item.o.length);
        expect(`${english.q} ${english.o.join(' ')}`).not.toMatch(PORTUGUESE);
        // Números iguais nas duas listas: nenhuma resposta trocou de lugar
        item.o.forEach((o, k) => { if (/^\d+$/.test(o)) expect(english.o[k]).toBe(o); });
      });
    }
    questions.BANK.forEach((item, i) => {
      const at = questions.QUIZ.indexOf(item);
      expect(questionsEn.BANK[i]).toBe(at >= 0 ? questionsEn.QUIZ[at] : questionsEn.GROUP[questions.GROUP.indexOf(item)]);
    });
  });

  // A palavra que prova a resposta certa, na Berean Bible, na ordem do QUIZ
  const PROOF = ['Noah', 'forty', 'Daniel', 'Bethlehem', 'David', 'wine', 'twelve', 'Peter', 'gives me strength', 'three days',
    'Moses', 'physician', 'shepherd', 'Joseph', 'Lazarus', 'Thomas', 'braids', 'seventh', 'Saul', 'Joseph', 'love, joy, peace', 'loved',
    'five', 'Sarah', 'Zacchaeus', 'Saul', 'forty', 'Ruth', 'Cain', 'plans'];
  const RIGHT = ['Noah', '40', 'Daniel', 'Bethlehem', 'David', 'Wine', '12', 'Peter', 'Philippians', '3',
    'Moses', 'Physician', 'Psalm 23', 'Joseph', 'Lazarus', 'Thomas', 'Shaved off the braids of his head', 'The seventh', 'Saul', 'Joseph', 'Galatians 5', 'John 3:16',
    'Five', 'Sarah', 'Zacchaeus', 'Saul', '40', 'Ruth', 'Cain', 'Jeremiah'];
  test('a resposta certa continua certa pelo versículo em inglês, e as citações são as palavras dele', () => {
    questions.QUIZ.forEach((item, i) => {
      const [book, chapter, verse] = item.ref;
      const text = en(() => getChapter(book, chapter)).verses.find((v) => v.verse === verse)?.text || '';
      const english = questionsEn.QUIZ[i];
      expect({ q: english.q, answer: english.o[item.a], proof: text.includes(PROOF[i]) }).toEqual({ q: english.q, answer: RIGHT[i], proof: true });
      for (const [, quote] of english.q.matchAll(/"([^"]+)"/g)) expect(text).toContain(quote);
    });
  });
});

describe('pergunta do dia', () => {
  test('a do banco fica gravada em português e cada um lê no seu idioma, com o mesmo índice certo', async () => {
    const item = daily.fromBank(TODAY);
    const english = questionsEn.BANK[questions.BANK.indexOf(item)];
    const read = await en(() => daily.today(ana, NOW));
    expect([read.question, read.options]).toEqual([english.q, english.o]);
    expect([db.questions[0].question, db.questions[0].options]).toEqual([item.q, JSON.stringify(item.o)]);
    const portuguese = await daily.today(ana, NOW);
    expect([portuguese.question, portuguese.options]).toEqual([item.q, item.o]);

    db.answers.push({ userId: 'ana', option: 0, congregationId: null });
    const [a, b] = [await en(() => daily.today(ana, NOW)), await daily.today(ana, NOW)];
    expect(a.correctIndex).toBe(b.correctIndex);
    const managed = await en(() => daily.scheduled(lider, NOW));
    expect(managed.questions[0].question).toBe(english.q);
  });

  test('a que o Vértice ou a liderança escreveu não se traduz, nem quando é igual à do banco', async () => {
    const item = questions.QUIZ[0];
    db.questions.push({ id: 'q1', churchId: 'c1', day: TODAY, question: item.q, options: JSON.stringify(item.o), answerIndex: 1, reference: null, createdById: 'lider' });
    const read = await en(() => daily.today(ana, NOW));
    expect([read.question, read.options]).toEqual([item.q, item.o]);
  });

  test('o versículo mostrado depois vem com o livro em inglês', () => {
    expect(en(() => daily.verseOf('GEN 6:13')).label).toBe('Genesis 6:13');
    expect(en(() => daily.verseOf('PSA 23:1'))).toEqual({ label: 'Psalm 23:1', text: expect.stringContaining('The LORD is my shepherd') });
    expect(daily.verseOf('PSA 23:1').label).toBe('Salmos 23:1');
  });
});

describe('desafio do dia', () => {
  test('banco em inglês: um para cada, na mesma ordem e com os mesmos minutos no título', () => {
    expect(CHALLENGES_EN).toHaveLength(CHALLENGES.length);
    CHALLENGES.forEach((item, i) => {
      expect(CHALLENGES_EN[i]).toEqual({ title: expect.any(String), text: expect.any(String) });
      expect(`${CHALLENGES_EN[i].title} ${CHALLENGES_EN[i].text}`).not.toMatch(PORTUGUESE);
      if (item.minutes) expect(CHALLENGES_EN[i].title).toContain(String(item.minutes));
      if (item.kind === 'mensagem') expect(CHALLENGES_EN[i].text).toContain('person below');
    });
  });

  test('gravado em português, lido em inglês; o da liderança não muda', async () => {
    const item = challenge.fromBank(TODAY);
    const read = await en(() => challenge.today({ ...ana, role: 'guardian' }, NOW));
    expect({ title: read.title, text: read.text }).toEqual(CHALLENGES_EN[CHALLENGES.indexOf(item)]);
    expect(read.kindLabel).not.toMatch(PORTUGUESE);
    expect([db.challenges[0].title, db.challenges[0].text]).toEqual([item.title, item.text]);
    db.challenges[0].createdById = 'lider';
    expect((await en(() => challenge.today({ ...ana, role: 'guardian' }, NOW))).title).toBe(item.title);
  });

  test('aviso da manhã: cada pessoa recebe no idioma da sua conta', async () => {
    db.users.push({ id: 'ana', language: 'pt' }, { id: 'joao', language: 'en' });
    await challenge.tick(NOW);
    const item = challenge.fromBank(TODAY);
    const titleOf = (id) => db.sent.find((n) => n.userId === id).title;
    expect(titleOf('ana')).toBe(`🔥 Desafio do dia: ${item.title}`);
    expect(titleOf('joao')).toBe(`🔥 Daily Challenge: ${CHALLENGES_EN[CHALLENGES.indexOf(item)].title}`);
  });
});

describe('aniversário no feed', () => {
  test('grava em português e mostra no idioma de quem lê', async () => {
    const saved = [];
    const service = new PostService({
      birthdayMembers: async () => [0, 1, 2].map((n) => { const d = new Date(Date.now() + (n - 1) * 86400000); return { id: `b${n}`, name: 'Bia Souza', birthDate: new Date(Date.UTC(2004, d.getUTCMonth(), d.getUTCDate())), birthdayNoticeYear: null }; }),
      createBirthdayPost: async (post) => { saved.push(post.content); },
    });
    await en(() => service.publishBirthdays('c1'));
    expect(saved.length).toBeGreaterThan(0);
    saved.forEach((content) => expect(content).toMatch(/^(Amanhã|Hoje) é aniversário de Bia Souza! 🎂 Deixe sua mensagem de parabéns\.$/));

    const tomorrow = { type: 'birthday', content: storedBirthday('Bia Souza', true) };
    expect(tomorrow.content).toBe('Amanhã é aniversário de Bia Souza! 🎂 Deixe sua mensagem de parabéns.');
    expect(en(() => storedBirthday('Bia Souza', false))).toBe('Hoje é aniversário de Bia Souza! 🎂 Deixe sua mensagem de parabéns.');
    const shown = (post) => new PostController({}).formatPostForResponse(post, 'ana').content;
    expect(en(() => shown(tomorrow))).toBe("Tomorrow is Bia Souza's birthday! 🎂 Leave a birthday message.");
    expect(shown(tomorrow)).toBe(tomorrow.content);
  });

  test('o que alguém escreveu, ou não bate no molde, volta como está', () => {
    const content = storedBirthday('Bia', true);
    expect(en(() => postText({ type: 'post', content }))).toBe(content);
    expect(en(() => postText({ type: 'birthday', content: `${content} Oi` }))).toBe(`${content} Oi`);
    expect(en(() => postText({ type: 'birthday', content: null }))).toBeNull();
  });
});

describe('Chama Viva', () => {
  test('"Chamar": gravado em português, lido em inglês; o que a pessoa escreveu não muda', () => {
    const content = en(() => storedNudge(3));
    expect(content).toBe('Salva a chama! 🔥 Faltam 3 horas para a meia-noite. Faz a missão de hoje na Fourux (1 minuto) 🙏');
    expect(en(() => nudgeText({ kind: 'chama', content }))).toBe("Save the flame! 🔥 3 hours left until midnight. Do today's mission on Fourux (1 minute) 🙏");
    [0, 1, 24].forEach((h) => expect(en(() => nudgeText({ kind: 'chama', content: storedNudge(h) }))).toMatch(/^Save the flame!/));
    expect(nudgeText({ kind: 'chama', content })).toBe(content);
    expect(en(() => nudgeText({ kind: null, content }))).toBe(content);
    expect(en(() => nudgeText({ kind: 'chama', content: 'Oi 3 vezes' }))).toBe('Oi 3 vezes');
  });

  test('versículo do dia: Berean Bible em inglês, sempre o mesmo no mesmo dia, quase sempre a mesma passagem', () => {
    let same = 0;
    for (let i = 0; i < 200; i += 1) {
      const d = flame.addDays('2026-12-11', i);
      const pt = flame.verseOfDay(d);
      const read = en(() => flame.verseOfDay(d));
      expect(en(() => flame.verseOfDay(d))).toEqual(read);
      expect(read.reference).not.toMatch(/Salmo|João/);
      expect(read.text).toBeTruthy();
      if (read.reference.match(/\d+:.+$/)[0] === pt.reference.match(/\d+:.+$/)[0]) same += 1;
    }
    expect(same).toBeGreaterThan(150);
  });
});

describe('pontos', () => {
  test('rótulos em inglês no "Meu dia", e em português para quem lê em português', async () => {
    db.events.push({ action: 'desafio', points: 30 }, { action: 'biblia', points: 4 }, { action: 'presenca', points: 10 });
    const read = await en(() => day.summaryOf('ana', TODAY));
    expect(read.done.map((d) => d.label)).toEqual(['Daily Challenge', 'Read the Bible', 'Attending a service']);
    [...read.done, ...read.missing].forEach((d) => expect(d.label).not.toMatch(PORTUGUESE));
    expect((await day.summaryOf('ana', TODAY)).done.map((d) => d.label)).toEqual(['Desafio do dia', 'Ler a Bíblia', 'Presença no culto']);
    // As regras não mudam com o idioma do pedido
    expect(points.RULES.presenca.label).toBe('Presença no culto');
  });

  test('ações recentes em inglês', async () => {
    db.events.push({ action: 'curtida', points: 1 }, { action: 'antiga', points: 1 });
    expect((await en(() => points.me(ana, { now: NOW }))).recent.map((r) => r.label)).toEqual(["Like someone's post", 'Points']);
  });

  test('resumo das 21h30: título e texto no idioma de cada conta', async () => {
    db.events.push({ action: 'desafio', points: 30 }, { action: 'biblia', points: 4 });
    db.users.push({ id: 'ana', language: 'pt' }, { id: 'joao', language: 'en' });
    await day.summaryTick(new Date('2026-12-12T02:35:00Z'));
    const of = (id) => db.sent.find((n) => n.userId === id);
    expect(of('ana')).toMatchObject({ title: '🏁 Seu dia na Fourux: +34 pontos', body: expect.stringMatching(/^Fez: desafio, Bíblia\. Faltou: /) });
    const both = db.sent.filter((n) => n.title === '🏁 Your day on Fourux: +34 points');
    expect(both.length).toBeGreaterThan(0);
    expect(both[0].body).toBe('Done: challenge, Bible. Missed: question of the day, post, comment, like, story, mission, quiz.');
  });
});

describe('outros textos guardados', () => {
  test('descrição automática de uma doação confirmada', () => {
    expect(en(() => claimDescription('Doação avisada pelo app: culto de domingo'))).toBe('Donation reported in the app: culto de domingo');
    expect(en(() => claimDescription('Doação avisada pelo app'))).toBe('Donation reported in the app');
    expect(claimDescription('Doação avisada pelo app: x')).toBe('Doação avisada pelo app: x');
    expect(en(() => claimDescription('Oferta do Pedro'))).toBe('Oferta do Pedro');
    expect(en(() => claimDescription(null))).toBeNull();
  });

  test('doação não confirmada: motivo pronto gravado em português, aviso (com o valor) no idioma da pessoa', async () => {
    const tesoureiro = { id: 'tes', churchId: 'c1', role: 'member', cargo: 'tesoureiro' };
    const reason = 'O valor é diferente do comprovante';
    db.users.push({ id: 'joao', language: 'en' });
    await rejectClaim(tesoureiro, 'd1', { reason });
    expect(db.saved[0].reason).toBe(reason);
    expect(db.sent[0]).toMatchObject({ title: 'The Treasury did not confirm your donation of $25.50', body: 'The amount is different from the receipt' });
    // Escrito à mão: vai como está
    await en(() => rejectClaim(tesoureiro, 'd1', { reason: 'Fale com o Pedro' }));
    expect(db.sent[1].body).toBe('Fale com o Pedro');
  });

  test('níveis da árvore e biblioteca de músicas', () => {
    expect(en(() => tree.levelOf(3))).toEqual({ key: 'jovem', name: 'Young tree', next: { name: 'Fruitful tree', missing: 2 } });
    expect(tree.levelOf(0).name).toBe('Semente');
    const library = en(() => stories.musicLibrary());
    expect(library).toHaveLength(stories.musicLibrary().length);
    library.forEach((m) => { expect(m.title).toBeTruthy(); expect(m.title).not.toMatch(PORTUGUESE); expect(m).not.toHaveProperty('titleEn'); });
    expect(stories.musicLibrary()[0].title).toBe('Adoração 1');
  });
});
