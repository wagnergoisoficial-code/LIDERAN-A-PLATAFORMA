// O cartão do versículo do dia no feed: um só para todos, com quem já leu. Base de dados real (temporária).
const { getPrismaClient, disconnectPrisma } = require('../../src/config/database');
const flame = require('../../src/modules/flame/flame.service');

const db = getPrismaClient();
const at = (d, h = 12) => new Date(Date.UTC(2027, 2, d, h + 5)); // março de 2027 em Connecticut, antes do dia 14
const uid = (id) => `ver-${id}`;
const people = {};
const person = async (id, churchId, extra = {}) => {
  people[id] = await db.user.create({ data: { id: uid(id), name: `${id} Teste`, email: `${id}@versiculo.test`, password: 'x', role: 'member', status: 'active', churchId, ...extra } });
};
const clear = async () => {
  await db.user.deleteMany({ where: { id: { startsWith: 'ver-' } } });
  await db.church.deleteMany({ where: { id: { startsWith: 'ver-' } } });
};

beforeEach(async () => {
  await clear();
  for (const id of ['c1', 'c2']) await db.church.create({ data: { id: uid(id), name: id } });
  for (const id of ['ana', 'bia', 'caio', 'dani', 'edu', 'fe', 'gil']) await person(id, uid('c1'));
  await person('fora', uid('c2'));
});
afterAll(async () => { await clear(); await disconnectPrisma(); });

test('o mesmo versículo para todos no mesmo dia, e outro no dia seguinte', async () => {
  const [ana, bia, next] = [await flame.verseCard(people.ana, at(10)), await flame.verseCard(people.bia, at(10, 22)), await flame.verseCard(people.ana, at(11))];
  expect(ana.verse.text.length).toBeGreaterThan(10);
  expect(bia.verse).toEqual(ana.verse);
  expect(next.verse).not.toEqual(ana.verse);
  expect([ana.mine, ana.count, ana.people]).toEqual([false, 0, []]);
});

test('"Amém, li" conta uma vez, aparece para a comunidade e vale na missão da Chama Viva', async () => {
  await flame.readVerse(people.ana, at(10));
  await flame.readVerse(people.ana, at(10, 13));
  await flame.readVerse(people.fora, at(10));
  const mine = await flame.verseCard(people.ana, at(10, 14));
  expect([mine.mine, mine.count, mine.people.map((p) => p.id)]).toEqual([true, 1, [uid('ana')]]);
  const other = await flame.verseCard(people.bia, at(10, 14));
  expect([other.mine, other.count]).toEqual([false, 1]);
  expect((await flame.progress(people.ana, at(10, 14))).verse).toBe(true);
});

test('no máximo cinco rostos, e nunca o de quem a pessoa bloqueou', async () => {
  for (const [i, id] of ['bia', 'caio', 'dani', 'edu', 'fe', 'gil'].entries()) await flame.readVerse(people[id], at(10, 8 + i));
  const card = await flame.verseCard(people.ana, at(10, 20));
  expect([card.count, card.people.map((p) => p.id)]).toEqual([6, ['gil', 'fe', 'edu', 'dani', 'caio'].map(uid)]);
  await db.blockedUser.create({ data: { blockerId: uid('ana'), blockedId: uid('gil') } });
  expect((await flame.verseCard(people.ana, at(10, 20))).people.map((p) => p.id)).toEqual(['fe', 'edu', 'dani', 'caio', 'bia'].map(uid));
});
