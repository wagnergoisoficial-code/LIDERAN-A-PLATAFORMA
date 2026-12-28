// Conquista de Canaã: uma jogada por noite, segredo entre as igrejas, a noite na hora certa, pontos, postos e o 3º dia.
jest.mock('../src/config/database', () => require('./helpers/canaa-db'));
jest.mock('../src/modules/push/push.service', () => ({ sendToUsers: jest.fn(async () => ({ sent: 0 })) }));

const { db, reset } = require('./helpers/canaa-db');
const push = require('../src/modules/push/push.service');
const canaa = require('../src/modules/games/canaa.service');
const R = require('../../public/jogos/canaa/regras');

const HOUR = 3600 * 1000;
const T0 = Date.UTC(2026, 11, 28, 17, 0, 0); // 28/12, meio-dia em Connecticut
let clock = T0;
const at = () => ({ now: new Date(clock) });
const user = (id) => db.users.find((u) => u.id === id);
const see = (id) => canaa.view(user(id), at());
const open = (data = {}) => canaa.start(user('lider'), { teamA: 'sede', teamB: 'wat', hour: 21, ...data }, at());
const near = async (id) => { const { war } = await see(id); return Object.keys(war.state.terras).filter((t) => war.state.terras[t].o !== war.side && R.podeIr(war.state, war.side, t)); };
const play = async (id, land, card) => { const { war } = await see(id); return canaa.play(user(id), { land: land || (await near(id))[0], card, night: war.night }, at()); };
const pts = (id) => db.events.filter((e) => e.userId === id).map((e) => [e.action, e.points, e.day]);

beforeEach(() => { reset(); clock = T0; push.sendToUsers.mockClear(); });

describe('temporada', () => {
  test('só a liderança começa, com duas igrejas diferentes e hora entre 18h e 22h', async () => {
    await expect(canaa.start(user('ana'), { teamA: 'sede', teamB: 'wat', hour: 21 }, at())).rejects.toThrow('liderança');
    await expect(open({ teamB: 'sede' })).rejects.toThrow('duas igrejas diferentes');
    await expect(open({ hour: 23 })).rejects.toThrow('entre 18h e 22h');
    await open();
    await expect(open()).rejects.toThrow('em andamento');
    const v = await see('ana');
    expect(v.war.left).toBe(9 * HOUR);
    expect(v.war.sides.map((s) => s.king)).toEqual([false, false, true, true]);
  });
  test('perto da hora, a semana começa no dia seguinte', async () => {
    clock = T0 + 8 * HOUR;
    await open();
    expect((await see('ana')).war.startsOn).toBe('2026-12-29');
  });
  test('Chicopee joga com a Sede; Danbury só assiste', async () => {
    await open();
    expect((await see('caio')).war.side).toBe(0);
    expect((await see('davi')).war.side).toBe(-1);
    await expect(canaa.play(user('davi'), { land: 'dor', night: 1 }, at())).rejects.toThrow('Esta semana é entre');
  });
});

describe('a jogada', () => {
  test('uma por noite, pode trocar, e a outra igreja só sabe quantos jogaram', async () => {
    await open();
    const [a, b] = await near('ana');
    await play('ana', a);
    await play('ana', b);
    expect(db.moves).toHaveLength(1);
    const rival = await see('bia');
    expect(rival.war.sides[0].played).toBe(1);
    expect(rival.war.moves).toEqual([]);
    expect(JSON.stringify(rival.war)).not.toContain('Ana');
    expect((await see('caio')).war.moves).toEqual([{ name: 'Ana', me: false, land: b, card: null }]);
  });
  test('longe demais não vale, e a noite que passou também não', async () => {
    await open();
    await expect(play('ana', 'jeb')).rejects.toThrow('longe demais');
    clock += 10 * HOUR;
    await expect(canaa.play(user('ana'), { land: 'dor', night: 1 }, at())).rejects.toThrow('A noite já passou');
  });
  test('6 jovens completam o exército; mais gente não dá mais força', () => {
    const state = JSON.parse(JSON.stringify(R.nova({ terras: Object.keys(R.T), casas: ['aco', 'dib', 'bas', 'gaz'], dias: 7, lados: [{}, {}, {}, {}] })));
    expect([0, 1, 3, 6, 40].map((n) => canaa.strengthOf(state, 0, n).total)).toEqual([0, 15, 25, 40, 40]);
  });
  test('cartas: só a do posto, uma por noite, cada uma uma vez por semana; os espias mostram os outros', async () => {
    await open();
    await expect(play('ana', null, 'trombetas')).rejects.toThrow('posto');
    const v = await play('ana', null, 'espias');
    expect(Array.isArray(v.war.spies.seen)).toBe(true);
    await expect(play('caio', null, 'espias')).rejects.toThrow('já usou a carta desta noite');
    clock += 10 * HOUR;
    await expect(play('caio', null, 'espias')).rejects.toThrow('já usou esta carta nesta semana');
  });
});

describe('a noite', () => {
  test('passa na hora marcada, uma vez só, com pontos e aviso no celular', async () => {
    await open();
    const [land] = (await near('ana')).filter((t) => R.T[t].w === 5);
    await play('ana', land);
    clock = T0 + 9 * HOUR - 1000;
    expect((await see('ana')).war.night).toBe(1);
    clock = T0 + 9 * HOUR + 1000;
    await Promise.all([see('ana'), see('bia'), canaa.tick(new Date(clock))]);
    const { war, honor } = await see('ana');
    expect(war.night).toBe(2);
    expect(war.last.played).toBe(true);
    expect(war.last.orders.some((o) => o.s === 0 && o.t === land && o.f === 15)).toBe(true);
    expect(pts('ana')).toEqual([['canaa', 5, '2026-12-28']]);
    expect(pts('bia')).toEqual([]);
    expect(honor).toBe(5);
    expect(push.sendToUsers).toHaveBeenCalledTimes(1);
    expect(push.sendToUsers.mock.calls[0][0]).toEqual(['ana']);
  });
  test('semana inteira: acaba na 7ª noite, a vencedora ganha pontos de quem jogou 3 noites, e o 3º dia é contado', async () => {
    await open();
    for (let n = 1; n <= 7; n += 1) {
      await play('ana');
      if (n === 1 || n === 3) await play('caio');
      if (n < 3) await play('bia');
      clock += 24 * HOUR;
    }
    const v = await see('lider');
    expect(v.war.finished).toBe(true);
    expect(v.war.back.all).toEqual({ players: 3, due: 3, back: 2 });
    expect(v.war.back.sides[1]).toEqual({ players: 1, due: 1, back: 0 });
    const won = v.war.winner;
    expect(pts('ana').filter(([a]) => a === 'canaa')).toHaveLength(7);
    expect(pts('ana').filter(([a]) => a === 'canaa_vitoria')).toHaveLength(won === 0 ? 1 : 0);
    expect(pts('caio').filter(([a]) => a === 'canaa_vitoria')).toHaveLength(0);
    expect((await see('ana')).honor).toBe(35 + (won === 0 ? 10 : 0));
    expect(db.wars).toHaveLength(1);
  });
  test('com o recomeço ligado, a semana seguinte começa em outro canto', async () => {
    await open({ repeat: true });
    const home = (s) => Object.keys(s.terras).find((t) => s.terras[t].casa && s.terras[t].o === 0);
    const first = home((await see('ana')).war.state);
    clock += 7 * 24 * HOUR;
    const { war } = await see('ana');
    expect(war.finished).toBe(false);
    expect(war.startsOn).toBe('2027-01-04');
    expect(home(war.state)).not.toBe(first);
  });
});

describe('partida entre jovens da mesma igreja', () => {
  // Sede e Chicopee são um time só no placar: 12 jovens, mais a Ana e o Caio
  const crowd = (n) => Array.from({ length: n }, (_, i) => { const id = `j${i + 1}`; if (!user(id)) db.users.push({ id, name: `Jovem${i + 1}`, congregationId: i % 3 ? 'sede' : 'chic', churchId: 'c1', status: 'active', role: 'member' }); return id; });
  const enter = (id) => canaa.joinMatch(user(id), at());
  const seeMatch = (id) => canaa.view(user(id), { ...at(), match: true });
  const playMatch = async (id) => { const { war } = await seeMatch(id); const land = Object.keys(war.state.terras).find((t) => war.state.terras[t].o !== war.side && R.podeIr(war.state, war.side, t)); return canaa.play(user(id), { land, night: war.night }, { ...at(), match: true }); };

  test('a lista espera 10; com o décimo, começa sozinha em dois times de 5', async () => {
    const ids = crowd(10);
    for (const id of ids.slice(0, 9)) await enter(id);
    const wait = await seeMatch('j1');
    expect(wait.war).toBeNull();
    expect(wait.lobby).toMatchObject({ need: 10, me: true });
    expect(wait.lobby.names).toHaveLength(9);
    expect((await seeMatch('ana')).lobby.me).toBe(false);
    const v = await enter('j10');
    expect(v.war.night).toBe(1);
    expect(v.lobby.names).toEqual([]);
    const sides = await Promise.all(ids.map(async (id) => (await seeMatch(id)).war.side));
    expect(sides.filter((x) => x === 0)).toHaveLength(5);
    expect(sides.filter((x) => x === 1)).toHaveLength(5);
    expect(push.sendToUsers.mock.calls[0][0]).toHaveLength(9);
  });
  test('entrar duas vezes conta uma, e dá para sair da lista', async () => {
    await enter('ana'); await enter('ana');
    expect((await seeMatch('ana')).lobby.names).toEqual(['Ana']);
    await canaa.leaveMatch(user('ana'), at());
    expect((await seeMatch('ana')).lobby).toMatchObject({ names: [], me: false });
  });
  test('10 celulares ao mesmo tempo: uma partida só, todos dentro, 5 contra 5', async () => {
    const ids = crowd(10);
    await Promise.all(ids.map(enter));
    expect(db.wars).toHaveLength(1);
    const sides = await Promise.all(ids.map(async (id) => (await seeMatch(id)).war.side));
    expect(sides.sort().join('')).toBe('0000011111');
  });
  test('quem chega depois vai para o time menor', async () => {
    for (const id of crowd(10)) await enter(id);
    await enter('ana'); await enter('caio');
    expect([(await seeMatch('ana')).war.side, (await seeMatch('caio')).war.side].sort()).toEqual([0, 1]);
  });
  test('a outra igreja não vê a partida nem entra nela', async () => {
    for (const id of crowd(10)) await enter(id);
    expect((await seeMatch('bia')).war).toBeNull();
    await enter('bia');
    expect((await seeMatch('bia')).lobby.names).toEqual(['Bia']);
    await expect(canaa.play(user('ana'), { land: 'dor', night: 1 }, { ...at(), match: true })).rejects.toThrow('Entre na partida primeiro');
  });
  test('corre ao lado da semana entre as igrejas sem se misturar, e não dá pontos nem honra', async () => {
    await open();
    const ids = crowd(10);
    for (const id of ids) await enter(id);
    expect(db.wars).toHaveLength(2);
    await playMatch('j1');
    expect((await see('j1')).war.moves).toEqual([]);
    await play('j1');
    expect((await seeMatch('j1')).war.moves).toHaveLength(1);
    const mapa = JSON.stringify((await see('bia')).war.state);
    clock = T0 + 9 * HOUR + 1000;
    expect((await seeMatch('j1')).war.night).toBe(2);
    expect(JSON.stringify(db.wars.find((w) => w.scope === 'igrejas').night)).toBe('1');
    expect(pts('j1')).toEqual([]);
    expect((await see('j1')).war.night).toBe(2);
    expect(JSON.stringify((await see('bia')).war.last.state)).toBe(mapa);
    expect(pts('j1')).toEqual([['canaa', 5, '2026-12-28']]);
    expect((await see('j1')).honor).toBe(5);
  });
  test('os segredos valem também aqui: o outro time só sabe quantos jogaram', async () => {
    const ids = crowd(10);
    for (const id of ids) await enter(id);
    await playMatch('j1');
    const side = (await seeMatch('j1')).war.side;
    for (const id of ids) { const { war } = await seeMatch(id); expect(war.moves).toHaveLength(war.side === side ? 1 : 0); expect(war.sides[side].played).toBe(1); }
  });
  test('7 noites, acaba, e a igreja pode começar outra', async () => {
    const ids = crowd(10);
    for (const id of ids) await enter(id);
    for (let n = 0; n < 7; n++) { await playMatch('j1'); clock += (n ? 24 : 9) * HOUR + 1000; }
    expect((await seeMatch('j1')).war.finished).toBe(true);
    expect(db.events).toEqual([]);
    for (const id of ids) await enter(id);
    expect((await seeMatch('j1')).war).toMatchObject({ finished: false, night: 1 });
    expect(db.wars).toHaveLength(2);
  });
});
