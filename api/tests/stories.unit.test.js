// Stories de 24 horas: postar (foto ou texto), barra do feed, visto por (só quem postou),
// apagar (quem postou ou a liderança), sumir em 24 horas com a foto, bloqueios e limites.
jest.mock('../src/config/database', () => {
  const tables = { story: [], storyView: [], upload: [], blockedUser: [], church: [], user: [] };
  const RELATIONS = { story: { author: ['user', 'authorId'] }, storyView: { user: ['user', 'userId'] } };
  let seq = 0;
  const cmp = (value, cond) => {
    if (cond === null) return value === null || value === undefined;
    if (typeof cond !== 'object' || cond instanceof Date) return value instanceof Date && cond instanceof Date ? value.getTime() === cond.getTime() : value === cond;
    return Object.entries(cond).every(([op, v]) => {
      if (op === 'in') return v.includes(value);
      if (op === 'notIn') return !v.includes(value);
      if (op === 'gt') return value > v;
      if (op === 'lte') return value <= v;
      throw new Error(`operador ${op}`);
    });
  };
  const match = (row, where = {}) => Object.entries(where).every(([k, v]) => cmp(row[k] ?? null, v));
  const read = (name, row, select) => {
    if (!row || !select) return row ? { ...row } : null;
    const out = {};
    Object.entries(select).forEach(([k, v]) => {
      if (k === '_count') out._count = { views: tables.storyView.filter((x) => x.storyId === row.id).length };
      else if (k === 'views') out.views = tables.storyView.filter((x) => x.storyId === row.id && match(x, v.where)).map((x) => read('storyView', x, v.select));
      else if (RELATIONS[name]?.[k]) {
        const [t, f] = RELATIONS[name][k];
        const r = tables[t].find((x) => x.id === row[f]);
        out[k] = r ? read(t, r, v.select) : null;
      } else out[k] = row[k] ?? null;
    });
    return out;
  };
  const sorted = (rows, orderBy) => {
    if (!orderBy) return rows;
    const [[f, dir]] = Object.entries(orderBy);
    return [...rows].sort((a, b) => (a[f] < b[f] ? -1 : a[f] > b[f] ? 1 : 0) * (dir === 'desc' ? -1 : 1));
  };
  const model = (name) => ({
    findUnique: async ({ where, select }) => read(name, tables[name].find((r) => match(r, where)), select),
    findFirst: async ({ where, select }) => read(name, tables[name].find((r) => match(r, where)), select),
    findMany: async ({ where, select, orderBy, take } = {}) => sorted(tables[name].filter((r) => match(r, where)), orderBy).slice(0, take || 1e9).map((r) => read(name, r, select)),
    count: async ({ where } = {}) => tables[name].filter((r) => match(r, where)).length,
    create: async ({ data, select }) => {
      if (name === 'storyView' && tables.storyView.some((v) => v.storyId === data.storyId && v.userId === data.userId)) {
        throw Object.assign(new Error('duplicado'), { code: 'P2002' });
      }
      const row = { id: `${name}${++seq}`, createdAt: new Date(Date.now() + seq), viewedAt: new Date(Date.now() + seq), ...data };
      tables[name].push(row);
      return read(name, row, select);
    },
    deleteMany: async ({ where }) => {
      const keep = tables[name].filter((r) => !match(r, where));
      const count = tables[name].length - keep.length;
      tables[name].length = 0; tables[name].push(...keep);
      if (name === 'story') tables.storyView.splice(0, tables.storyView.length, ...tables.storyView.filter((v) => tables.story.some((s) => s.id === v.storyId)));
      return { count };
    },
  });
  const prisma = { tables };
  Object.keys(tables).forEach((n) => { prisma[n] = model(n); });
  return { getPrismaClient: () => prisma };
});

const { getPrismaClient } = require('../src/config/database');
const stories = require('../src/modules/stories/story.service');

const { tables } = getPrismaClient();
const member = (id, name, extra = {}) => ({ id, name, profileImage: null, churchId: 'c1', status: 'active', role: 'member', ...extra });
const ana = member('ana', 'Ana Souza');
const bia = member('bia', 'Bia Lima');
const caio = member('caio', 'Caio Rocha');
const lider = member('lider', 'Wagner Gois', { role: 'leader' });
const pai = member('pai', 'Pai', { role: 'guardian' });
const at = (h) => new Date(Date.UTC(2026, 11, 16, h));

beforeEach(() => {
  Object.keys(tables).forEach((k) => { tables[k].length = 0; });
  tables.user.push(ana, bia, caio, lider, pai);
  tables.church.push({ id: 'c1', leaderID: 'lider' });
});
const photo = () => { const u = { id: `up${tables.upload.length + 1}` }; tables.upload.push(u); return `/uploads/${u.id}`; };

test('posta foto com legenda ou só texto; sai do ar em 24 horas', async () => {
  const s1 = await stories.create(ana, { text: 'Culto hoje 🔥' }, photo(), at(10));
  expect(s1).toMatchObject({ imageUrl: '/uploads/up1', text: 'Culto hoje 🔥', bg: null });
  expect(s1.expiresAt.getTime() - at(10).getTime()).toBe(24 * 3600 * 1000);
  const s2 = await stories.create(ana, { text: 'Deus é fiel', bg: 'verde' }, null, at(11));
  expect(s2).toMatchObject({ imageUrl: null, bg: 'verde' });
  const cor = await stories.create(ana, { text: 'Oi', bg: 'rosa-neon' }, null, at(11));
  expect(cor.bg).toBe('roxo');
});

test('sem foto e sem texto, ou texto grande demais: recusa e apaga a foto enviada', async () => {
  await expect(stories.create(ana, { text: '   ' }, null, at(10))).rejects.toThrow('Escolha uma foto ou escreva um texto');
  const url = photo();
  await expect(stories.create(ana, { text: 'x'.repeat(201) }, url, at(10))).rejects.toThrow('no máximo 200');
  expect(tables.upload).toHaveLength(0);
});

test('responsável não posta story', async () => {
  expect(stories.canPost(pai)).toBe(false);
  await expect(stories.create(pai, { text: 'oi' }, null, at(10))).rejects.toThrow('para os jovens');
});

test('no máximo 15 stories no ar por pessoa', async () => {
  for (let i = 0; i < 15; i += 1) await stories.create(bia, { text: `s${i}` }, null, at(10));
  await expect(stories.create(bia, { text: 'mais um' }, null, at(10))).rejects.toThrow('15 stories no ar');
});

test('barra do feed: o meu primeiro, depois quem tem story não visto', async () => {
  await stories.create(bia, { text: 'Bia 1' }, null, at(8));
  await stories.create(caio, { text: 'Caio 1' }, null, at(9));
  await stories.create(ana, { text: 'Ana 1' }, null, at(10));
  const [caioStory] = tables.story.filter((s) => s.authorId === 'caio');
  await stories.view(ana, caioStory.id, at(11));
  const bar = await stories.list(ana, at(12));
  expect(bar.map((g) => [g.author.name, g.mine, g.allSeen])).toEqual([
    ['Ana Souza', true, true], ['Bia Lima', false, false], ['Caio Rocha', false, true],
  ]);
  expect(bar[0].items[0].views).toBe(0);
  expect(bar[1].items[0].views).toBeUndefined();
});

test('visto por: só quem postou vê, e quem postou não conta', async () => {
  const s = await stories.create(ana, { text: 'Ana' }, null, at(10));
  await stories.view(bia, s.id, at(11));
  await stories.view(bia, s.id, at(11));
  await stories.view(caio, s.id, at(12));
  await stories.view(ana, s.id, at(12));
  const list = await stories.viewers(ana, s.id, at(13));
  expect(list.map((v) => v.name).sort()).toEqual(['Bia Lima', 'Caio Rocha']);
  expect((await stories.list(ana, at(13)))[0].items[0].views).toBe(2);
  await expect(stories.viewers(bia, s.id, at(13))).rejects.toThrow('Só quem postou');
});

test('apagar: quem postou ou a liderança; outro jovem não', async () => {
  const s = await stories.create(bia, { text: 'Bia' }, photo(), at(10));
  await expect(stories.remove(caio, s.id, at(11))).rejects.toThrow('Só quem postou ou a liderança');
  await stories.remove(lider, s.id, at(11));
  expect(tables.story).toHaveLength(0);
  expect(tables.upload).toHaveLength(0);
});

test('depois de 24 horas: some da barra e a limpeza apaga o story e a foto', async () => {
  await stories.create(bia, { text: 'Bia' }, photo(), at(1));
  await stories.create(caio, { text: 'Caio' }, null, at(10));
  expect((await stories.list(ana, new Date(at(1).getTime() + 25 * 3600 * 1000))).map((g) => g.author.name)).toEqual(['Caio Rocha']);
  await expect(stories.view(ana, tables.story[0].id, new Date(at(1).getTime() + 25 * 3600 * 1000))).rejects.toThrow('já saiu do ar');
  expect(await stories.cleanup(new Date(at(1).getTime() + 25 * 3600 * 1000))).toBe(1);
  expect(tables.story.map((s) => s.authorId)).toEqual(['caio']);
  expect(tables.upload).toHaveLength(0);
});

test('quem eu bloqueei não aparece na minha barra', async () => {
  await stories.create(caio, { text: 'Caio' }, null, at(10));
  tables.blockedUser.push({ blockerId: 'ana', blockedId: 'caio' });
  expect(await stories.list(ana, at(11))).toEqual([]);
  expect((await stories.list(bia, at(11)))).toHaveLength(1);
});

describe('Música nos stories', () => {
  const track = (over = {}) => ({
    id: '2f6e8c1a-1111-4222-8333-944455556666', title: 'Morning Light', creator: 'Ana Música', license: 'by', license_version: '4.0',
    license_url: 'https://creativecommons.org/licenses/by/4.0/', source: 'jamendo', url: 'https://prod-1.storage.jamendo.com/?trackid=1&format=mp31',
    foreign_landing_url: 'https://www.jamendo.com/track/1', duration: 180000, ...over,
  });
  const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
  afterEach(() => { delete global.fetch; });

  test('biblioteca do culto: 29 instrumentais servidos pelo nosso site', async () => {
    const lib = stories.musicLibrary();
    expect(lib).toHaveLength(29);
    expect(lib.every((m) => m.url.startsWith('/musicas/px-') && m.url.endsWith('.mp3'))).toBe(true);
    const s = await stories.create(ana, { text: 'Bom dia', musicSource: 'biblioteca', musicId: lib[0].id }, null, at(10));
    expect(s.music).toMatchObject({ title: lib[0].title, url: lib[0].url, source: 'biblioteca', license: 'pixabay' });
    expect((await stories.list(bia, at(11)))[0].items[0].music.title).toBe(lib[0].title);
    await expect(stories.create(ana, { text: 'x', musicSource: 'biblioteca', musicId: 'px-000' }, null, at(10))).rejects.toThrow('não encontrada');
  });

  test('Openverse: só cc0 e by do Jamendo; o servidor confere a licença', async () => {
    global.fetch = jest.fn(async () => reply(track()));
    const s = await stories.create(ana, { text: 'Louvor', musicSource: 'openverse', musicId: track().id }, null, at(10));
    expect(s.music).toMatchObject({ title: 'Morning Light', artist: 'Ana Música', license: 'by', sourceUrl: 'https://www.jamendo.com/track/1' });
    expect(global.fetch.mock.calls[0][0]).toBe(`https://api.openverse.org/v1/audio/${track().id}/`);
    for (const bad of [{ license: 'by-nc' }, { license: 'by-sa' }, { license: 'by-nd' }, { source: 'freesound' }, { url: 'http://x.mp3' }]) {
      global.fetch = jest.fn(async () => reply(track(bad)));
      await expect(stories.create(ana, { text: 'x', musicSource: 'openverse', musicId: track().id }, null, at(10))).rejects.toThrow('licença que permite');
    }
  });

  test('busca filtra licença e guarda o resultado por 1 hora', async () => {
    global.fetch = jest.fn(async () => reply({ results: [track(), track({ id: 'b', license: 'by-nc' }), track({ id: 'c', license: 'cc0' })] }));
    const found = await stories.searchMusic('piano adoração');
    expect(found.map((m) => m.license)).toEqual(['by', 'cc0']);
    const url = new URL(global.fetch.mock.calls[0][0]);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ license: 'cc0,by', source: 'jamendo', category: 'music' });
    await stories.searchMusic('Piano Adoração');
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  test('Openverse cheio ou fora do ar: mensagem clara e a biblioteca continua', async () => {
    global.fetch = jest.fn(async () => reply({}, 429));
    await expect(stories.searchMusic('gospel 429')).rejects.toThrow('Muitas buscas de música');
    global.fetch = jest.fn(async () => { throw new Error('rede'); });
    await expect(stories.searchMusic('gospel rede')).rejects.toThrow('Use a biblioteca do culto');
  });
});

describe('Sugestões de busca de música', () => {
  afterEach(() => { delete global.fetch; });
  test('só mostra palavras que trazem músicas livres e para se o Openverse estiver cheio', async () => {
    const ok = { id: '2f6e8c1a-1111-4222-8333-944455556666', title: 'T', creator: 'A', license: 'by', source: 'jamendo', url: 'https://x/a.mp3' };
    global.fetch = jest.fn(async (url) => {
      const q = new URL(url).searchParams.get('q');
      if (q === 'hope') return { ok: false, status: 429, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ results: ['piano', 'guitar'].includes(q) ? [ok] : [] }) };
    });
    expect(await stories.musicSuggestions()).toEqual(['piano', 'guitar']);
  });
});
