// Notificações no celular: chaves criadas pelo servidor, aparelhos, envio de verdade e limpeza
jest.mock('../src/config/database', () => {
  const db = { settings: {}, subs: [] };
  const dup = () => Object.assign(new Error('duplicado'), { code: 'P2002' });
  const prisma = {
    db,
    appSetting: {
      findUnique: async ({ where }) => (db.settings[where.key] ? { key: where.key, value: db.settings[where.key] } : null),
      create: async ({ data }) => { if (db.settings[data.key]) throw dup(); db.settings[data.key] = data.value; return data; },
    },
    pushSubscription: {
      upsert: async ({ where, create, update }) => {
        const found = db.subs.find((s) => s.endpoint === where.endpoint);
        if (found) return Object.assign(found, update);
        db.subs.push({ ...create }); return create;
      },
      deleteMany: async ({ where }) => {
        const before = db.subs.length;
        db.subs = db.subs.filter((s) => !(s.endpoint === where.endpoint && (!where.userId || s.userId === where.userId)));
        return { count: before - db.subs.length };
      },
      findMany: async ({ where }) => db.subs.filter((s) => where.userId.in.includes(s.userId)),
    },
  };
  return { getPrismaClient: () => prisma };
});

const http = require('http');
const crypto = require('crypto');

const ana = { id: 'ana' };
const bia = { id: 'bia' };

// Um aparelho de mentira: chaves de verdade (como as do navegador)
const device = () => {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return { p256dh: ecdh.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') };
};

// Cada teste começa do zero (sem chaves guardadas na memória do serviço)
let push;
let db;
let webpush;
beforeEach(() => {
  jest.resetModules();
  delete process.env.VAPID_PUBLIC_KEY; delete process.env.VAPID_PRIVATE_KEY;
  db = require('../src/config/database').getPrismaClient().db;
  db.settings = {}; db.subs = [];
  webpush = require('web-push');
  push = require('../src/modules/push/push.service');
});

test('as chaves são criadas uma vez e guardadas no banco', async () => {
  const first = await push.publicKey();
  expect(first).toMatch(/^[A-Za-z0-9_-]{80,}$/);
  expect(JSON.parse(db.settings.vapid).privateKey).toBeTruthy();
  // Outro servidor (ou depois de reiniciar): lê a mesma chave do banco
  const saved = db.settings.vapid;
  jest.resetModules();
  require('../src/config/database').getPrismaClient().db.settings = { vapid: saved };
  const again = require('../src/modules/push/push.service');
  expect(await again.publicKey()).toBe(first);
});

test('ativar no aparelho: guarda; o mesmo aparelho noutra conta passa para essa conta; sair apaga só a própria', async () => {
  const keys = device();
  await push.subscribe(ana, { endpoint: 'https://push.example.com/abc', keys }, 'iPhone');
  expect(db.subs).toEqual([expect.objectContaining({ endpoint: 'https://push.example.com/abc', userId: 'ana', userAgent: 'iPhone' })]);
  await push.subscribe(bia, { endpoint: 'https://push.example.com/abc', keys }, 'iPhone');
  expect(db.subs).toHaveLength(1);
  expect(db.subs[0].userId).toBe('bia');
  await push.unsubscribe(ana, 'https://push.example.com/abc');
  expect(db.subs).toHaveLength(1);
  await push.unsubscribe(bia, 'https://push.example.com/abc');
  expect(db.subs).toHaveLength(0);
  await expect(push.subscribe(ana, { endpoint: 'http://inseguro.com/x', keys }, '')).rejects.toThrow('Não foi possível ativar');
  await expect(push.subscribe(ana, { endpoint: 'https://push.example.com/x', keys: {} }, '')).rejects.toThrow('Não foi possível ativar');
});

test('envio de verdade (criptografado) e aparelho que saiu é apagado', async () => {
  const received = [];
  const server = http.createServer((req, res) => {
    let size = 0;
    req.on('data', (chunk) => { size += chunk.length; });
    req.on('end', () => {
      received.push({ url: req.url, encoding: req.headers['content-encoding'], auth: req.headers.authorization, size });
      res.statusCode = req.url === '/gone' ? 410 : 201;
      res.end();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  // O webpush exige https no endereço; aqui o pedido é desviado para o servidor local de teste
  const original = webpush.sendNotification;
  jest.spyOn(webpush, 'sendNotification').mockImplementation((sub, payload, options) => {
    const details = webpush.generateRequestDetails(sub, payload, options);
    return new Promise((resolve, reject) => {
      const target = new URL(details.endpoint);
      const req = http.request({ host: '127.0.0.1', port, path: target.pathname, method: details.method, headers: details.headers }, (res) => {
        res.resume();
        res.on('end', () => (res.statusCode >= 400 ? reject(Object.assign(new Error('falhou'), { statusCode: res.statusCode })) : resolve({ statusCode: res.statusCode })));
      });
      req.on('error', reject);
      req.end(details.body);
    });
  });
  try {
    await push.subscribe(ana, { endpoint: 'https://push.example.com/ok', keys: device() }, '');
    await push.subscribe(ana, { endpoint: 'https://push.example.com/gone', keys: device() }, '');
    await push.subscribe(bia, { endpoint: 'https://push.example.com/bia', keys: device() }, '');
    const result = await push.sendToUsers(['ana'], { title: '🔴 Ao vivo', body: 'Culto de jovens', url: '/' });
    expect(result).toEqual({ sent: 1 });
    expect(received.map((r) => r.url).sort()).toEqual(['/gone', '/ok']);
    expect(received[0]).toMatchObject({ encoding: 'aes128gcm' });
    expect(received[0].auth).toMatch(/^vapid t=/);
    expect(received[0].size).toBeGreaterThan(50);
    expect(db.subs.map((s) => s.endpoint).sort()).toEqual(['https://push.example.com/bia', 'https://push.example.com/ok']);
  } finally {
    webpush.sendNotification = original;
    server.close();
  }
});

test('para onde a notificação leva', () => {
  expect(push.urlFor('conversation', 'c1')).toBe('/messages?c=c1');
  expect(push.urlFor('live', 'l1')).toBe('/');
  expect(push.urlFor('post', 'p1')).toBe('/');
});

test('sem aparelhos não faz nada e erros nunca derrubam a ação', async () => {
  await expect(push.sendToUsers([], { title: 'x' })).resolves.toEqual({ sent: 0 });
  await expect(push.sendToUsers(['ninguem'], { title: 'x' })).resolves.toEqual({ sent: 0 });
});

test('o notificador só manda para o celular quando pedido (push: true)', async () => {
  const pushService = require('../src/modules/push/push.service');
  const notifier = require('../src/shared/utils/notifier');
  const spy = jest.spyOn(pushService, 'sendToUsers').mockResolvedValue({ sent: 1 });
  await notifier.notifyUsers(['ana'], { type: 'new_post', title: 'Secretaria publicou no feed', body: 'Reunião sábado', linkType: 'post', linkId: 'p1' });
  expect(spy).not.toHaveBeenCalled();
  await notifier.notifyUsers(['ana', 'bia'], { type: 'counsel', title: '💬 Ana precisa conversar com você', body: 'Responda no PV', linkType: 'conversation', linkId: 'c9', push: true });
  expect(spy).toHaveBeenCalledWith(['ana', 'bia'], { title: '💬 Ana precisa conversar com você', body: 'Responda no PV', url: '/messages?c=c9', tag: null });
});

test('no aparelho: o aviso com etiqueta toca; o silencioso (quiet) só troca o texto do que já está na tela', async () => {
  const fs = require('fs');
  const path = require('path');
  const shown = [];
  const on = {};
  const self = {
    addEventListener: (name, fn) => { on[name] = fn; }, skipWaiting: () => {}, clients: { claim: async () => {} },
    registration: { showNotification: async (title, options) => { shown.push({ title, ...options }); } },
  };
  new Function('self', fs.readFileSync(path.join(__dirname, '../../public/sw.js'), 'utf8'))(self);
  const push = (data) => { let done; on.push({ data: { json: () => data }, waitUntil: (p) => { done = p; } }); return done; };
  await push({ title: 'Bia comentou sua publicação', body: 'Lindo!', url: '/post/1', tag: 'amigos' });
  await push({ title: 'Caio e Bia falaram com você', body: '2 comentários', url: '/post/1', tag: 'amigos', quiet: true });
  await push({ title: 'Sem etiqueta' });
  expect(shown.map((n) => [n.title, n.tag, n.renotify, n.silent, n.data.url])).toEqual([
    ['Bia comentou sua publicação', 'amigos', true, false, '/post/1'],
    ['Caio e Bia falaram com você', 'amigos', false, true, '/post/1'],
    ['Sem etiqueta', undefined, false, false, '/'],
  ]);
});
