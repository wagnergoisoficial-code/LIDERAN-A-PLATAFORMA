// Base de dados em memória para os testes do Duelo ao vivo: só o que o duelo e os pontos usam do Prisma.
const db = { users: [], congregations: [], events: [], duels: [], players: [], answers: [] };
let seq = 0;

const ok = (value, cond) => {
  if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
    if ('in' in cond) return cond.in.includes(value);
    if ('not' in cond) return cond.not === null ? value !== null && value !== undefined : value !== cond.not;
    if ('gte' in cond) return value >= cond.gte && (cond.lt === undefined || value < cond.lt);
  }
  return cond === null ? value === null || value === undefined : value === cond;
};
const match = (row, where = {}) => Object.entries(where).every(([k, c]) => ok(row[k], c));
const dup = () => { throw Object.assign(new Error('dup'), { code: 'P2002' }); };
const change = (row, data) => Object.entries(data).forEach(([k, v]) => { row[k] = v && typeof v === 'object' && 'increment' in v ? row[k] + v.increment : v; });
const newest = (rows) => [...rows].sort((a, b) => b.createdAt - a.createdAt);
const full = (d) => ({
  ...d,
  players: db.players.filter((p) => p.duelId === d.id).map((p) => ({ ...p, user: { name: db.users.find((u) => u.id === p.userId)?.name } })),
  answers: db.answers.filter((a) => a.duelId === d.id).map((a) => ({ ...a })),
});
const addPlayer = (data) => {
  if (db.players.some((p) => p.duelId === data.duelId && p.userId === data.userId)) dup();
  db.players.push({ score: 0, right: 0, answered: 0, seenAt: new Date(), createdAt: new Date(), ...data });
};

const client = {
  db,
  $transaction: async (ops) => { const out = []; for (const op of ops) out.push(await op); return out; },
  user: {
    findUnique: async ({ where }) => {
      const u = db.users.find((x) => x.id === where.id);
      return u ? { ...u, congregation: db.congregations.find((c) => c.id === u.congregationId) || null } : null;
    },
  },
  congregation: { findMany: async ({ where }) => db.congregations.filter((c) => match(c, where)) },
  pointEvent: {
    count: async ({ where }) => db.events.filter((e) => match(e, where)).length,
    aggregate: async ({ where }) => ({ _sum: { points: db.events.filter((e) => match(e, where)).reduce((n, e) => n + e.points, 0) } }),
    findMany: async ({ where }) => db.events.filter((e) => match(e, where)),
    create: async ({ data }) => {
      if (db.events.some((e) => e.userId === data.userId && e.action === data.action && e.refId === data.refId)) dup();
      db.events.push({ ...data }); return data;
    },
  },
  duel: {
    findUnique: async ({ where }) => { const d = db.duels.find((x) => x.id === where.id); return d ? full(d) : null; },
    findMany: async ({ where, take }) => newest(db.duels.filter((d) => match(d, where))).slice(0, take).map(full),
    create: async ({ data }) => {
      seq += 1;
      const { players, ...rest } = data;
      const row = { id: `d${seq}`, cuts: '{}', startedAt: null, finishedAt: null, scoreA: 0, scoreB: 0, winner: null, createdAt: new Date(), ...rest };
      db.duels.push(row);
      addPlayer({ duelId: row.id, ...players.create });
      return { ...row };
    },
    updateMany: async ({ where, data }) => { const rows = db.duels.filter((d) => match(d, where)); rows.forEach((d) => change(d, data)); return { count: rows.length }; },
    deleteMany: async ({ where }) => {
      const gone = db.duels.filter((d) => match(d, where)).map((d) => d.id);
      for (const k of ['players', 'answers']) db[k] = db[k].filter((x) => !gone.includes(x.duelId));
      db.duels = db.duels.filter((d) => !gone.includes(d.id));
      return { count: gone.length };
    },
  },
  duelPlayer: {
    create: async ({ data }) => { addPlayer(data); return data; },
    update: async ({ where }) => where,
    updateMany: async ({ where, data }) => { const rows = db.players.filter((p) => match(p, where)); rows.forEach((p) => change(p, data)); return { count: rows.length }; },
    deleteMany: async ({ where }) => { db.players = db.players.filter((p) => !match(p, where)); return {}; },
  },
  duelAnswer: {
    create: async ({ data }) => {
      if (db.answers.some((a) => a.duelId === data.duelId && a.index === data.index && a.userId === data.userId)) dup();
      db.answers.push({ ...data }); return data;
    },
  },
};
// A resposta e os pontos dela entram juntos ou não entram: a soma só acontece se a resposta foi aceite
client.$transaction = async ([answer, player]) => { await answer; await player(); };
client.duelPlayer.update = ({ where, data }) => () => {
  const key = where.duelId_userId;
  change(db.players.find((p) => p.duelId === key.duelId && p.userId === key.userId), data);
};

const reset = () => {
  for (const k of Object.keys(db)) db[k] = [];
  db.congregations.push(
    { id: 'sede', churchId: 'c1', name: 'UMADBRÁS Sede', scoreWithId: null },
    { id: 'chic', churchId: 'c1', name: 'UMADBRÁS Chicopee', scoreWithId: 'sede' },
    { id: 'wat', churchId: 'c1', name: 'UMADBRÁS Waterbury', scoreWithId: null },
    { id: 'dan', churchId: 'c1', name: 'UMADBRÁS Danbury', scoreWithId: null },
  );
  const people = { ana: ['Ana Souza', 'sede'], caio: ['Caio Lima', 'chic'], bia: ['Bia Reis', 'wat'], leo: ['Leo Dias', 'wat'], davi: ['Davi Melo', 'dan'], sem: ['Sem Igreja', null] };
  for (const [id, [name, congregationId]] of Object.entries(people)) db.users.push({ id, name, congregationId, churchId: 'c1', status: 'active', role: 'member' });
  db.users.push({ id: 'fora', name: 'De Fora', congregationId: null, churchId: 'c2', status: 'active', role: 'member' });
  db.users.push({ id: 'mae', name: 'Mãe', congregationId: 'sede', churchId: 'c1', status: 'active', role: 'guardian' });
};

module.exports = { getPrismaClient: () => client, db, reset };
