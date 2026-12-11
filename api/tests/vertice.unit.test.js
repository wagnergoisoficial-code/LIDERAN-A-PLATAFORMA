// Vértice: quem posta, voto secreto de 7 dias, a resposta da liderança e o post especial (um de cada vez)
jest.mock('../src/config/database', () => {
  const db = { church: { id: 'c1', name: 'UMADBRÁS-CT', leaderID: 'lider' }, ideas: [], votes: [], highlights: [] };
  const people = { lider: 'Wagner', ana: 'Ana', bia: 'Bia', caio: 'Caio' };
  const withRel = (i) => ({ ...i, createdBy: { id: i.createdById, name: people[i.createdById] }, votes: db.votes.filter((v) => v.ideaId === i.id) });
  const after = (d, w) => !w || new Date(d).getTime() > new Date(w.gt).getTime();
  const prisma = {
    db,
    church: { findUnique: async () => ({ ...db.church }) },
    idea: {
      findMany: async ({ where }) => db.ideas.filter((i) => i.churchId === where.churchId).slice().reverse().map(withRel),
      findFirst: async ({ where }) => { const i = db.ideas.find((x) => x.id === where.id && x.churchId === where.churchId); return i ? withRel(i) : null; },
      findUnique: async ({ where }) => withRel(db.ideas.find((x) => x.id === where.id)),
      count: async ({ where }) => db.ideas.filter((i) => i.churchId === where.churchId && i.createdById === where.createdById && i.status === where.status && after(i.votingEndsAt, where.votingEndsAt)).length,
      create: async ({ data }) => { const i = { id: `i${db.ideas.length + 1}`, status: 'open', createdAt: new Date(), ...data }; db.ideas.push(i); return withRel(i); },
      update: async ({ where, data }) => withRel(Object.assign(db.ideas.find((x) => x.id === where.id), data)),
      delete: async ({ where }) => { db.ideas = db.ideas.filter((x) => x.id !== where.id); },
    },
    ideaVote: {
      upsert: async ({ where, update, create }) => {
        const k = where.ideaId_userId;
        const v = db.votes.find((x) => x.ideaId === k.ideaId && x.userId === k.userId);
        if (v) Object.assign(v, update); else db.votes.push({ ...create });
      },
    },
    verticeHighlight: {
      findFirst: async ({ where }) => {
        const h = db.highlights.filter((x) => x.churchId === where.churchId && (where.id ? x.id === where.id : true) && after(x.expiresAt, where.expiresAt)).pop();
        return h ? { ...h, createdBy: { id: h.createdById, name: people[h.createdById] } } : null;
      },
      create: async ({ data }) => { const h = { id: `h${db.highlights.length + 1}`, createdAt: new Date(), ...data }; db.highlights.push(h); return { ...h, createdBy: { id: h.createdById } }; },
      update: async ({ where, data }) => Object.assign(db.highlights.find((x) => x.id === where.id), data),
    },
  };
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/shared/utils/notifier', () => ({ notifyChurch: jest.fn(async () => {}), notifyUser: jest.fn(async () => {}), preview: (t) => t }));

const { getPrismaClient } = require('../src/config/database');
const { notifyChurch } = require('../src/shared/utils/notifier');
const v = require('../src/modules/vertice/vertice.service');

const db = getPrismaClient().db;
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 11, 15);
const lider = { id: 'lider', churchId: 'c1', role: 'leader' };
const ana = { id: 'ana', churchId: 'c1', role: 'member', cargo: 'vertice' };
const bia = { id: 'bia', churchId: 'c1', role: 'member', cargo: null };
const caio = { id: 'caio', churchId: 'c1', role: 'member', cargo: 'tesoureiro' };

beforeEach(() => { db.ideas = []; db.votes = []; db.highlights = []; notifyChurch.mockClear(); });

test('o Vértice posta uma ideia; quem não é do Vértice não posta', async () => {
  const idea = await v.createIdea(ana, { title: 'Culto ao ar livre no verão', description: 'No parque de Waterbury' }, NOW);
  expect(idea).toMatchObject({ voting: true, yes: 0, no: 0, myVote: null, status: 'open' });
  expect(new Date(idea.votingEndsAt).getTime()).toBe(NOW + 7 * DAY);
  expect(notifyChurch).toHaveBeenCalledWith('c1', 'ana', expect.objectContaining({ linkType: 'idea' }));
  await expect(v.createIdea(bia, { title: 'Uma ideia qualquer' }, NOW)).rejects.toThrow('Só o Vértice');
  await expect(v.createIdea(caio, { title: 'Uma ideia qualquer' }, NOW)).rejects.toThrow('Só o Vértice');
  await expect(v.createIdea(lider, { title: 'Ideia do líder' }, NOW)).resolves.toBeTruthy();
  await expect(v.createIdea(ana, { title: 'Oi' }, NOW)).rejects.toThrow('pelo menos 5');
});

test('no máximo 3 ideias em votação por pessoa', async () => {
  for (let i = 1; i <= 3; i++) await v.createIdea(ana, { title: `Ideia número ${i}` }, NOW);
  await expect(v.createIdea(ana, { title: 'Ideia número 4' }, NOW)).rejects.toThrow('3 ideias em votação');
  // Depois de 7 dias, as antigas já não contam
  await expect(v.createIdea(ana, { title: 'Ideia número 4' }, NOW + 8 * DAY)).resolves.toBeTruthy();
});

test('voto secreto: cada um vê os totais e só o próprio voto; pode mudar; depois de 7 dias fecha', async () => {
  const idea = await v.createIdea(ana, { title: 'Retiro em março' }, NOW);
  await v.vote(bia, idea.id, true, NOW + 1000);
  await v.vote(caio, idea.id, false, NOW + 2000);
  const seenByBia = await v.vote(bia, idea.id, true, NOW + 3000);
  expect(seenByBia).toMatchObject({ yes: 1, no: 1, myVote: true });
  expect(JSON.stringify(seenByBia)).not.toContain('caio');
  const changed = await v.vote(caio, idea.id, true, NOW + 4000);
  expect(changed).toMatchObject({ yes: 2, no: 0, myVote: true });
  await expect(v.vote(bia, idea.id, 'sim', NOW)).rejects.toThrow('Sim ou Não');
  await expect(v.vote(bia, idea.id, false, NOW + 8 * DAY)).rejects.toThrow('já terminou');
  const list = await v.listIdeas(ana, NOW + 1000);
  expect(list[0]).toMatchObject({ yes: 2, no: 0, myVote: null });
});

test('só a liderança responde "Vai acontecer" ou "Agora não", e todos são avisados', async () => {
  const idea = await v.createIdea(ana, { title: 'Noite de louvor' }, NOW);
  await expect(v.decide(ana, idea.id, { status: 'yes' }, NOW)).rejects.toThrow('Só a liderança');
  notifyChurch.mockClear();
  const done = await v.decide(lider, idea.id, { status: 'yes', note: 'Vai ser no dia 20 de março!' }, NOW + 7 * DAY);
  expect(done).toMatchObject({ status: 'yes', decisionNote: 'Vai ser no dia 20 de março!', voting: false });
  expect(notifyChurch).toHaveBeenCalledWith('c1', 'lider', expect.objectContaining({ title: 'Vai acontecer: Noite de louvor' }));
  await expect(v.decide(lider, idea.id, { status: 'talvez' }, NOW)).rejects.toThrow('Vai acontecer');
});

test('apagar: quem escreveu ou a liderança; outro jovem não', async () => {
  const idea = await v.createIdea(ana, { title: 'Gincana bíblica' }, NOW);
  await expect(v.removeIdea(bia, idea.id)).rejects.toThrow('Só quem escreveu');
  await v.removeIdea(lider, idea.id);
  expect(db.ideas).toHaveLength(0);
});

test('post especial: 3 dias no topo, um de cada vez; o líder pode tirar', async () => {
  const h = await v.createHighlight(ana, { content: 'Sábado tem vigília! Traga um amigo.', color: 'roxo' }, NOW);
  expect(new Date(h.expiresAt).getTime()).toBe(NOW + 3 * DAY);
  await expect(v.createHighlight(ana, { content: 'Outro post especial', color: 'azul' }, NOW + DAY)).rejects.toThrow('Só um de cada vez');
  await expect(v.createHighlight(bia, { content: 'Post de quem não é do Vértice' }, NOW + 4 * DAY)).rejects.toThrow('Só o Vértice');
  expect((await v.activeHighlight(bia, NOW + DAY)).content).toBe('Sábado tem vigília! Traga um amigo.');
  await expect(v.endHighlight(bia, h.id, NOW + DAY)).rejects.toThrow('Só quem escreveu');
  await v.endHighlight(lider, h.id, NOW + DAY);
  expect(await v.activeHighlight(bia, NOW + DAY + 1000)).toBeNull();
  // Cor desconhecida vira a primeira da lista
  expect((await v.createHighlight(ana, { content: 'Novo post especial', color: 'neon' }, NOW + 2 * DAY)).color).toBe('vinho');
});
