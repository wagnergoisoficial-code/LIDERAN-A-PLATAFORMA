// Duelo de igrejas ao vivo: relógio no servidor, respostas escondidas, placar por média e pontos no campeonato.
jest.mock('../src/config/database', () => require('./helpers/duel-db'));

const { db, reset } = require('./helpers/duel-db');
const duel = require('../src/modules/games/duel.service');
const BANK = require('../src/modules/games/duel-questions');

const T0 = Date.UTC(2026, 11, 26, 15, 0, 0); // 26/12, 10h em Connecticut
let clock = 0;
const at = () => ({ now: new Date(T0 + clock) });
const user = (id) => db.users.find((u) => u.id === id);
const items = (id) => JSON.parse(db.duels.find((d) => d.id === id).items);
const right = (id, i) => duel.rightOf(items(id)[i]);
const wrong = (id, i) => { const r = right(id, i); return Array.isArray(r) ? [...r].reverse() : r === 0 ? 1 : 0; };
const see = (who, id) => duel.state(user(who), id, at());
const say = (who, id, index, choice) => duel.answer(user(who), id, { index, choice }, at());
/** Anda no relógio até a fase pedida. */
const until = async (who, id, phase) => {
  for (let n = 0; n < 60; n += 1) {
    const v = await see(who, id);
    if (v.phase === phase) return v;
    clock += v.left + 1;
  }
  throw new Error(`nunca chegou em ${phase}`);
};
const open = async (host = 'ana', guest = 'bia', data = { rivalId: 'wat' }) => {
  const v = await duel.create(user(host), data, at());
  await duel.join(user(guest), v.id, at());
  await duel.start(user(host), v.id, at());
  return v.id;
};
const pts = (who) => db.events.filter((e) => e.userId === who).map((e) => [e.action, e.points]);

beforeEach(() => { reset(); clock += 24 * 3600 * 1000; });

describe('perguntas', () => {
  test('banco: pelo menos 14 por monte, opções sem repetir e a palavra trocada existe no versículo', () => {
    for (const { lv } of duel.MONTES) expect(BANK[lv].length).toBeGreaterThanOrEqual(14);
    for (const [lv, list] of Object.entries(BANK)) {
      for (const q of list) {
        expect(q.w && q.ref).toBeTruthy();
        if (lv === '8') expect(duel.rightOf({ lv: 8, id: q.id })).toBeGreaterThanOrEqual(0);
        else expect(new Set(q.o).size).toBe(lv === '1' ? 2 : 4);
      }
    }
  });

  test('a cópia do jogo no mesmo celular está em dia', () => {
    const { execFileSync } = require('child_process');
    const script = require('path').join(__dirname, '..', 'scripts', 'duelo-perguntas.js');
    expect(String(execFileSync(process.execPath, [script, '--check']))).toContain('atualizado');
  });

  test('a subida tem uma pergunta de cada monte, do fácil ao dificílimo; um monte só tem sete; e as recentes ficam para depois', () => {
    expect(duel.draw(0, new Set()).map((i) => i.lv)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const used = new Set(BANK[9].slice(0, 7).map((q) => q.id));
    const seven = duel.draw(9, used);
    expect(seven).toHaveLength(duel.ONE_MONTE);
    expect(seven.some((i) => used.has(i.id))).toBe(false);
    for (let n = 0; n < 200; n += 1) expect(duel.draw(5, new Set()).some((i) => String(i.order) === '0,1,2,3')).toBe(false);
  });
});

describe('entrar', () => {
  test('cada um joga pela sua igreja; Chicopee entra com a Sede; quem é de outra só assiste', async () => {
    const { id } = await duel.create(user('ana'), { rivalId: 'wat' }, at());
    expect((await duel.join(user('caio'), id, at())).side).toBe('a');
    expect((await duel.join(user('bia'), id, at())).side).toBe('b');
    await expect(duel.join(user('davi'), id, at())).rejects.toThrow('entre');
    expect(await see('davi', id)).toMatchObject({ side: null, canJoin: false });
    await expect(duel.join(user('sem'), id, at())).rejects.toThrow('Escolha a sua igreja');
    await expect(see('fora', id)).rejects.toThrow('não existe');
    await expect(duel.create(user('mae'), {}, at())).rejects.toThrow('jovens');
    await expect(duel.create(user('ana'), { rivalId: 'sede' }, at())).rejects.toThrow('outra igreja');
  });

  test('desafio aberto: a primeira igreja que entra vira a adversária', async () => {
    const { id, b } = await duel.create(user('ana'), {}, at());
    expect(b).toBeNull();
    await expect(duel.start(user('ana'), id, at())).rejects.toThrow('Falta alguém');
    expect((await duel.join(user('davi'), id, at())).b.name).toBe('UMADBRÁS Danbury');
    await expect(duel.join(user('bia'), id, at())).rejects.toThrow('entre');
  });

  test('só quem criou começa; se ele sumir, qualquer jogador pode', async () => {
    const { id } = await duel.create(user('ana'), { rivalId: 'wat' }, at());
    await duel.join(user('bia'), id, at());
    await expect(duel.start(user('bia'), id, at())).rejects.toThrow();
    clock += duel.AWAY_MS + 1000;
    expect((await duel.start(user('bia'), id, at())).phase).toBe('largada');
  });

  test('quem criou cancela; um desafio novo apaga o que não começou; o esquecido some da lista', async () => {
    const one = await duel.create(user('ana'), {}, at());
    const two = await duel.create(user('ana'), {}, at());
    await expect(see('ana', one.id)).rejects.toThrow('não existe');
    expect((await duel.lobby(user('bia'), at())).open).toHaveLength(1);
    clock += duel.WAIT_MS + 1000;
    expect((await duel.lobby(user('bia'), at())).open).toHaveLength(0);
    expect(await duel.leave(user('ana'), two.id)).toEqual({ left: true });
    await expect(see('bia', two.id)).rejects.toThrow('não existe');
  });
});

describe('a partida', () => {
  test('a resposta certa não sai do servidor antes de a pergunta fechar, nem o placar entrega quem acertou', async () => {
    const id = await open();
    let v = await until('ana', id, 'pergunta');
    expect(v.reveal).toBeUndefined();
    v = await say('ana', id, 0, right(id, 0));
    expect(v.phase).toBe('pergunta');
    expect(v.mine).toEqual({ choice: right(id, 0) });
    expect([v.a.score, v.a.players[0].right, v.a.players[0].answered]).toEqual([0, 0, true]);
    v = await until('bia', id, 'resposta');
    expect(v.reveal.right).toBe(right(id, 0));
    expect(v.a.score).toBe(15); // monte 1: 10 pelo acerto e 5 por responder na hora
    expect(v.reveal.a).toEqual({ right: 1, answered: 1 });
  });

  test('uma resposta por pergunta, só na hora certa e só com opção que existe', async () => {
    const id = await open();
    await expect(say('ana', id, 0, 0)).rejects.toThrow('tempo');
    await until('ana', id, 'pergunta');
    await expect(say('ana', id, 0, 7)).rejects.toThrow('inválida');
    await expect(say('ana', id, 0, [0, 1, 2, 3])).rejects.toThrow('inválida');
    await expect(say('ana', id, 1, 0)).rejects.toThrow('tempo');
    await expect(say('davi', id, 0, 0)).rejects.toThrow('Entre no duelo');
    await say('ana', id, 0, 0);
    await expect(say('ana', id, 0, 1)).rejects.toThrow('já respondeu');
    clock += duel.MONTES[0].seconds * 1000 + duel.CLOSE_MS;
    await expect(say('bia', id, 0, 0)).rejects.toThrow('tempo');
  });

  test('quando todos respondem, a pergunta fecha na hora; quem saiu não segura o jogo', async () => {
    const id = await open();
    await duel.join(user('leo'), id, at());
    await until('ana', id, 'pergunta');
    await say('ana', id, 0, 0);
    expect((await say('bia', id, 0, 0)).phase).toBe('pergunta'); // falta o Leo
    expect((await say('leo', id, 0, 0)).phase).toBe('resposta');
    clock += duel.AWAY_MS + 1; // o Leo fechou o app: só os outros dão sinal
    await until('bia', id, 'pergunta');
    await until('ana', id, 'pergunta');
    await say('ana', id, 1, 0);
    expect((await say('bia', id, 1, 0)).phase).toBe('resposta');
  });

  test('monte 10: as pistas chegam uma por uma', async () => {
    const id = await open('ana', 'bia', { rivalId: 'wat', level: 10 });
    const v = await until('ana', id, 'pergunta');
    expect([v.question.clues.length, v.question.clueCount]).toEqual([1, 3]);
    clock += 32000 * 0.2;
    expect((await see('ana', id)).question.clues).toHaveLength(2);
    clock += 32000 * 0.2;
    expect((await see('ana', id)).question.clues).toHaveLength(3);
  });

  test('do monte 6 em diante, errar tira pontos, mas ninguém fica abaixo de zero', async () => {
    const id = await open('ana', 'bia', { rivalId: 'wat', level: 6 });
    await until('ana', id, 'pergunta');
    await say('ana', id, 0, right(id, 0));
    let v = await say('bia', id, 0, wrong(id, 0));
    expect([v.a.score, v.b.score, v.mine.points]).toEqual([90, 0, 0]);
    await until('ana', id, 'monte');
    await until('ana', id, 'pergunta');
    await say('ana', id, 1, wrong(id, 1));
    v = await say('bia', id, 1, right(id, 1));
    expect([v.a.score, v.b.score]).toEqual([60, 90]);
  });

  test('o placar é a média de quem respondeu: igreja maior não leva vantagem', async () => {
    const id = await open();
    await duel.join(user('leo'), id, at());
    await until('ana', id, 'pergunta');
    await say('ana', id, 0, right(id, 0));
    await say('bia', id, 0, right(id, 0));
    const v = await say('leo', id, 0, wrong(id, 0));
    expect([v.a.score, v.b.score]).toEqual([15, 8]);
  });
});

describe('o fim e o campeonato', () => {
  const play = async (id, ana, bia) => {
    const total = items(id).length;
    for (let i = 0; i < total; i += 1) {
      if (i) await until('ana', id, 'monte');
      await until('bia', id, 'pergunta');
      await until('ana', id, 'pergunta');
      if (ana(i) !== null) await say('ana', id, i, ana(i) ? right(id, i) : wrong(id, i));
      if (bia(i) !== null) await say('bia', id, i, bia(i) ? right(id, i) : wrong(id, i));
    }
    return until('ana', id, 'fim');
  };

  test('jogar vale 5 e vencer vale mais 10, uma vez só, na igreja de cada um', async () => {
    const id = await open();
    const v = await play(id, () => true, (i) => i < 3);
    expect(v.result).toMatchObject({ winner: 'a', prize: 15, mine: { right: 10, answered: 10, enough: true } });
    await Promise.all([see('bia', id), see('ana', id), duel.lobby(user('leo'), at())]);
    expect(pts('ana')).toEqual([['duelo', 5], ['duelo_vitoria', 10]]);
    expect(pts('bia')).toEqual([['duelo', 5]]);
    expect(db.events.map((e) => e.congregationId).sort()).toEqual(['sede', 'sede', 'wat']);
    expect(db.duels[0]).toMatchObject({ winner: 'a' });
  });

  test('por dia: 2 duelos e 1 vitória valem pontos', async () => {
    for (let n = 0; n < 3; n += 1) { await play(await open(), () => true, () => false); clock += 60000; }
    expect(pts('ana')).toEqual([['duelo', 5], ['duelo_vitoria', 10], ['duelo', 5]]);
  });

  test('quem respondeu menos da metade não ganha, e sem adversário jogando não há vitória que valha', async () => {
    const v = await play(await open(), () => true, () => null);
    expect(v.result.winner).toBe('a');
    expect(pts('ana')).toEqual([['duelo', 5]]);
    expect(pts('bia')).toEqual([]);
  });

  test('empate: os dois ganham só por jogar', async () => {
    const v = await play(await open(), () => false, () => false);
    expect(v.result.winner).toBe('empate');
    expect([pts('ana'), pts('bia')]).toEqual([[['duelo', 5]], [['duelo', 5]]]);
  });

  test('todos fecharam o app antes do fim: o duelo fecha sozinho quando alguém abre a lista', async () => {
    const id = await open('ana', 'bia', { rivalId: 'wat', level: 1 });
    for (let i = 0; i < 7; i += 1) { await until('ana', id, 'pergunta'); await until('bia', id, 'pergunta'); await say('ana', id, i, right(id, i)); await say('bia', id, i, wrong(id, i)); if (i < 6) await until('ana', id, 'monte'); }
    clock += 60000;
    expect((await duel.lobby(user('davi'), at())).open).toEqual([]);
    expect(pts('ana')).toEqual([['duelo', 5], ['duelo_vitoria', 10]]);
  });
});
