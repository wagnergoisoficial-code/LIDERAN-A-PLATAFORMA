// Base de dados em memória para os testes da Conquista de Canaã: só o que o jogo e os pontos usam do Prisma.
const db = { users: [], congregations: [], events: [], wars: [], moves: [], players: [] };
let seq = 0;

const ok = (value, cond) => {
  if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
    if ('in' in cond) return cond.in.includes(value);
    if ('not' in cond) return cond.not === null ? value !== null && value !== undefined : value !== cond.not;
  }
  return cond === null ? value === null || value === undefined : value === cond;
};
const match = (row, where = {}) => Object.entries(where).every(([k, c]) => ok(row[k], c));
const dup = () => { throw Object.assign(new Error('dup'), { code: 'P2002' }); };
const full = (m) => ({ ...m, user: { name: db.users.find((u) => u.id === m.userId)?.name }, war: { ...db.wars.find((w) => w.id === m.warId) } });

const client = {
  user: {
    findUnique: async ({ where }) => {
      const u = db.users.find((x) => x.id === where.id);
      return u ? { ...u, congregation: db.congregations.find((c) => c.id === u.congregationId) || null } : null;
    },
  },
  congregation: { findMany: async ({ where }) => db.congregations.filter((c) => match(c, where)) },
  pointEvent: {
    count: async ({ where }) => db.events.filter((e) => match(e, where)).length,
    create: async ({ data }) => {
      if (db.events.some((e) => e.userId === data.userId && e.action === data.action && e.refId === data.refId)) dup();
      db.events.push({ ...data }); return data;
    },
  },
  canaaWar: {
    findFirst: async ({ where }) => { const w = db.wars.filter((x) => match(x, where)).sort((a, b) => b.createdAt - a.createdAt)[0]; return w ? { ...w } : null; },
    findUnique: async ({ where }) => { const w = db.wars.find((x) => x.id === where.id); return w ? { ...w } : null; },
    findMany: async ({ where }) => db.wars.filter((w) => match(w, where)).map((w) => ({ ...w })),
    count: async ({ where }) => db.wars.filter((w) => match(w, where)).length,
    create: async ({ data }) => {
      if (db.wars.some((w) => w.churchId === data.churchId && w.scope === data.scope && w.startsOn === data.startsOn)) dup();
      seq += 1;
      const row = { id: `w${seq}`, night: 1, history: '[]', kings: '[]', winner: null, finishedAt: null, repeat: false, ...data };
      db.wars.push(row); return { ...row };
    },
    updateMany: async ({ where, data }) => { const rows = db.wars.filter((w) => match(w, where)); rows.forEach((w) => Object.assign(w, data)); return { count: rows.length }; },
  },
  canaaPlayer: {
    findMany: async ({ where }) => db.players.filter((p) => match(p, where)).map((p) => ({ ...p, user: { name: db.users.find((u) => u.id === p.userId)?.name } })),
    findFirst: async ({ where }) => db.players.find((p) => match(p, where)) || null,
    create: async ({ data }) => { if (db.players.some((p) => p.scope === data.scope && p.warId === data.warId && p.userId === data.userId)) dup(); db.players.push({ ...data }); return data; },
    deleteMany: async ({ where }) => { const n = db.players.length; db.players = db.players.filter((p) => !match(p, where)); return { count: n - db.players.length }; },
  },
  canaaMove: {
    findMany: async ({ where }) => db.moves.filter((m) => match(m, where)).map(full),
    findFirst: async ({ where }) => { const m = db.moves.find((x) => match(x, where)); return m ? full(m) : null; },
    upsert: async ({ where, create, update }) => {
      const m = db.moves.find((x) => match(x, where.warId_night_userId));
      if (m) return Object.assign(m, update);
      db.moves.push({ ...create }); return create;
    },
  },
};

const reset = () => {
  for (const k of Object.keys(db)) db[k] = [];
  db.congregations.push(
    { id: 'sede', churchId: 'c1', name: 'UMADBRÁS Sede', scoreWithId: null },
    { id: 'chic', churchId: 'c1', name: 'UMADBRÁS Chicopee', scoreWithId: 'sede' },
    { id: 'wat', churchId: 'c1', name: 'UMADBRÁS Waterbury', scoreWithId: null },
    { id: 'dan', churchId: 'c1', name: 'UMADBRÁS Danbury', scoreWithId: null },
  );
  const people = { ana: ['Ana Souza', 'sede'], caio: ['Caio Lima', 'chic'], bia: ['Bia Reis', 'wat'], leo: ['Leo Dias', 'wat'], davi: ['Davi Melo', 'dan'] };
  for (const [id, [name, congregationId]] of Object.entries(people)) db.users.push({ id, name, congregationId, churchId: 'c1', status: 'active', role: 'member' });
  db.users.push({ id: 'lider', name: 'Líder', congregationId: 'dan', churchId: 'c1', status: 'active', role: 'leader' });
};

module.exports = { getPrismaClient: () => client, db, reset };
