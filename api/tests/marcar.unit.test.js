// Marcar pessoas: só gente ativa da mesma comunidade, sem bloqueio, até 10, sem "@todos";
// aviso no celular para quem foi marcado; tirar a marcação; @menções nos comentários.
jest.mock('../src/config/database', () => {
  const t = { user: [], blockedUser: [], tag: [], notification: [] };
  let seq = 0;
  const cmp = (v, c) => {
    if (c && typeof c === 'object' && !Array.isArray(c)) {
      return Object.entries(c).every(([op, x]) => {
        if (op === 'in') return x.includes(v);
        if (op === 'notIn') return !x.includes(v);
        if (op === 'not') return x === null ? v != null : v !== x;
        return false;
      });
    }
    return (v ?? null) === c;
  };
  const match = (row, where = {}) => Object.entries(where).every(([k, c]) => (k === 'OR' ? c.some((w) => match(row, w)) : cmp(row[k], c)));
  const withUser = (row, select) => {
    const out = { ...row };
    if (select?.user) { const u = t.user.find((x) => x.id === row.userId); out.user = u ? { id: u.id, name: u.name } : null; }
    return out;
  };
  const prisma = {
    __t: t,
    user: {
      findMany: async ({ where }) => t.user.filter((u) => match(u, where)).map((u) => ({ ...u, congregation: null })),
      findUnique: async ({ where }) => t.user.find((u) => u.id === where.id) || null,
    },
    blockedUser: { findMany: async ({ where }) => t.blockedUser.filter((b) => match(b, where)) },
    tag: {
      create: async ({ data, select }) => {
        const dup = t.tag.find((x) => x.userId === data.userId && ['postId', 'videoId', 'storyId'].some((f) => data[f] && x[f] === data[f]));
        if (dup) { const e = new Error('dup'); e.code = 'P2002'; throw e; }
        const row = { id: `t${++seq}`, postId: null, videoId: null, storyId: null, createdAt: new Date(), ...data };
        t.tag.push(row);
        return withUser(row, select);
      },
      findUnique: async ({ where }) => t.tag.find((x) => x.id === where.id) || null,
      deleteMany: async ({ where }) => { const before = t.tag.length; t.tag = t.tag.filter((x) => !match(x, where)); prisma.__t.tag = t.tag; return { count: before - t.tag.length }; },
      findMany: async () => [],
    },
    notification: { createMany: async ({ data }) => { t.notification.push(...data); return { count: data.length }; } },
  };
  return { getPrismaClient: () => prisma };
});
jest.mock('../src/modules/push/push.service', () => {
  const sent = [];
  return { __sent: sent, sendToUsers: async (ids, payload) => { sent.push({ ids, ...payload }); return { sent: ids.length }; }, urlFor: (type, id) => `${type}:${id}` };
});

const { getPrismaClient } = require('../src/config/database');
const push = require('../src/modules/push/push.service');
const tags = require('../src/modules/tags/tag.service');
const { mentionedIds, plainText, keepOnly } = require('../src/shared/utils/mentions');

const db = getPrismaClient().__t;
const person = (id, extra = {}) => ({ id, name: `Pessoa ${id}`, churchId: 'c1', status: 'active', role: 'member', ...extra });
const ANA = { id: 'ana', name: 'Ana Souza', churchId: 'c1', role: 'member' };

beforeEach(() => {
  db.user.length = 0; db.blockedUser.length = 0; db.tag.length = 0; db.notification.length = 0; push.__sent.length = 0;
  db.user.push(person('ana', { name: 'Ana Souza' }), person('bia'), person('caio'), person('davi', { churchId: 'c2' }),
    person('edu', { status: 'suspended' }), person('fe', { role: 'guardian' }), person('gil'));
});

test('lista de quem dá para marcar: só gente ativa da comunidade, sem eu e sem bloqueados', async () => {
  db.blockedUser.push({ blockerId: 'gil', blockedId: 'ana' });
  const list = await tags.people(ANA);
  expect(list.map((p) => p.id).sort()).toEqual(['bia', 'caio']);
});

test('marcar: só valem as pessoas certas, cada uma recebe aviso no celular', async () => {
  db.blockedUser.push({ blockerId: 'ana', blockedId: 'caio' });
  const made = await tags.tagOn(ANA, 'post', 'p1', JSON.stringify(['bia', 'caio', 'davi', 'edu', 'fe', 'ana', 'x']), { photo: true, label: 'Culto de jovens' });
  expect(made.map((m) => m.userId)).toEqual(['bia']);
  expect(db.tag).toHaveLength(1);
  expect(db.notification).toEqual([expect.objectContaining({ userId: 'bia', type: 'tag', title: 'Ana Souza marcou você numa foto', linkId: 'p1', linkType: 'tag_post' })]);
  expect(push.__sent).toEqual([expect.objectContaining({ ids: ['bia'], title: 'Ana Souza marcou você numa foto' })]);
});

test('sem @todos: "todos" não é ninguém', async () => {
  const made = await tags.tagOn(ANA, 'video', 'v1', ['todos', '@todos'], { label: 'Louvor' });
  expect(made).toEqual([]);
  expect(push.__sent).toEqual([]);
});

test('no máximo 10 pessoas por vez e sem repetir', async () => {
  for (let i = 0; i < 15; i += 1) db.user.push(person(`m${i}`));
  const ids = Array.from({ length: 15 }, (_, i) => `m${i}`);
  const made = await tags.tagOn(ANA, 'story', 's1', [...ids, 'm0'], { label: '' });
  expect(made).toHaveLength(10);
  const again = await tags.tagOn(ANA, 'story', 's1', ['m0'], { label: '' });
  expect(again).toEqual([]);
  expect(db.notification.filter((n) => n.title === 'Ana Souza marcou você no story')).toHaveLength(10);
});

test('tirar a marcação: quem foi marcado ou quem marcou; os outros não', async () => {
  const [made] = await tags.tagOn(ANA, 'post', 'p1', ['bia'], {});
  await expect(tags.untag({ id: 'caio', churchId: 'c1' }, made.id)).rejects.toThrow('Só quem foi marcado');
  await expect(tags.untag({ id: 'bia', churchId: 'c1' }, made.id)).resolves.toEqual({ removed: true });
  expect(db.tag).toHaveLength(0);
  await expect(tags.untag({ id: 'bia', churchId: 'c1' }, made.id)).rejects.toThrow('Marcação não encontrada');
});

test('menções no comentário: o texto guarda o link, a prévia mostra só @Nome', () => {
  const text = 'Olha isso @[Bia Lima](bia) e @[Caio](caio)! @[Bia Lima](bia)';
  expect(mentionedIds(text)).toEqual(['bia', 'caio']);
  expect(plainText(text)).toBe('Olha isso @Bia Lima e @Caio! @Bia Lima');
  expect(keepOnly(text, ['caio'])).toBe('Olha isso @Bia Lima e @[Caio](caio)! @Bia Lima');
});

test('menção de quem não pode (outra comunidade, bloqueado) vira texto simples e não avisa', async () => {
  db.blockedUser.push({ blockerId: 'caio', blockedId: 'ana' });
  const m = await tags.prepareMentions(ANA, 'Oi @[Bia](bia), @[Caio](caio) e @[Davi](davi)');
  expect(m.ids).toEqual(['bia']);
  expect(m.text).toBe('Oi @[Bia](bia), @Caio e @Davi');
  await tags.notifyMentions(ANA, m.ids, { skip: [], text: m.text, linkId: 'p1', linkType: 'tag_post' });
  expect(db.notification).toEqual([expect.objectContaining({ userId: 'bia', type: 'mention', title: 'Ana Souza mencionou você num comentário', body: 'Oi @Bia, @Caio e @Davi' })]);
  expect(push.__sent[0].ids).toEqual(['bia']);
});

test('quem já recebe o aviso de comentário (o dono) não recebe dois avisos', async () => {
  await tags.notifyMentions(ANA, ['bia', 'caio'], { skip: ['bia'], text: 'oi', linkId: 'p1', linkType: 'tag_post' });
  expect(db.notification.map((n) => n.userId)).toEqual(['caio']);
});
