// QR fixo na porta de cada igreja, para quando não há secretaria no culto.
// O QR não muda, então uma foto dele mandada no grupo serviria em casa: por isso a presença
// só vale com o celular perto do local da igreja, que um líder salva uma vez, estando lá.
// A chamada do dia daquela igreja é criada sozinha no primeiro check-in.
const crypto = require('crypto');
const { getPrismaClient } = require('../../config/database');
const config = require('../../config/environment');
const { ValidationError, NotFoundError, ForbiddenError } = require('../../shared/errors/AppError');
const { attendanceScope } = require('./congregation.service');
const { ticketFor } = require('./checkin.service');
const { tr, trKey, trData } = require('../../shared/i18n');

// As igrejas da comunidade ficam em Connecticut e Massachusetts
const TIME_ZONE = 'America/New_York';
// Raio em volta da igreja (metros), mais uma folga pela imprecisão do GPS dentro do prédio
const RADIUS_M = 250;
const SLACK_MAX_M = 150;
// Localização pior que isto não diz onde a pessoa está (ex.: só pela internet)
const WORST_ACCURACY_M = 1000;
// Para salvar o local da igreja, a localização precisa ser boa
const SAVE_ACCURACY_M = 150;
// Gravado em português; ao devolver, trData
const DOOR_TITLE = trKey('Culto de jovens');

const prisma = () => getPrismaClient();

const doorKey = (congregationId) =>
  crypto.createHmac('sha256', `${config.jwt.secret}:porta-qr`).update(String(congregationId)).digest('base64url').slice(0, 22);

const validKey = (congregationId, key) => {
  if (typeof key !== 'string' || key.length !== 22) return false;
  const expected = Buffer.from(doorKey(congregationId));
  const given = Buffer.from(key);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
};

const coordsOf = (body = {}) => {
  const lat = Number(body.latitude);
  const lng = Number(body.longitude);
  const acc = Number(body.accuracy);
  if (body.latitude == null || body.longitude == null || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new ValidationError(tr('Não deu para saber onde você está. Ligue a localização do celular e tente de novo.'));
  }
  return { lat, lng, acc: Number.isFinite(acc) && acc > 0 ? acc : Infinity };
};

// Distância entre dois pontos na Terra, em metros
const distanceM = (a, b) => {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
};

const isNear = (here, church) => distanceM(here, church) - Math.min(here.acc, SLACK_MAX_M) <= RADIUS_M;

// O dia do culto no fuso das igrejas, guardado à meia-noite UTC como as chamadas da secretaria
const dayOf = (now) => {
  const local = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
  return new Date(`${local}T00:00:00.000Z`);
};

const located = (c) => c.latitude != null && c.longitude != null && !!c.locationSetById;

// Uma chamada por igreja por dia: a da igreja, senão a de todas as igrejas, senão cria.
// A fila evita duas chamadas quando vários jovens leem o QR no mesmo segundo.
const queues = new Map();
const todayCall = async (congregation, now) => {
  const date = dayOf(now);
  const key = `${congregation.id}:${date.toISOString()}`;
  const run = async () => {
    const select = { id: true, title: true };
    const found = await prisma().rollCall.findFirst({ where: { churchId: congregation.churchId, date, congregationId: congregation.id }, orderBy: { createdAt: 'asc' }, select })
      || await prisma().rollCall.findFirst({ where: { churchId: congregation.churchId, date, congregationId: null }, orderBy: { createdAt: 'asc' }, select });
    if (found) return found;
    return prisma().rollCall.create({
      data: { date, title: DOOR_TITLE, churchId: congregation.churchId, congregationId: congregation.id, createdById: congregation.locationSetById },
      select,
    });
  };
  const next = (queues.get(key) || Promise.resolve()).catch(() => {}).then(run);
  queues.set(key, next);
  try {
    return await next;
  } finally {
    if (queues.get(key) === next) queues.delete(key);
  }
};

const congregationFor = async (congregationId, key) => {
  const id = String(congregationId || '');
  if (!validKey(id, key)) throw new ValidationError(tr('Este QR não é válido. Use o QR da porta da igreja.'));
  const congregation = await prisma().congregation.findUnique({
    where: { id },
    select: { id: true, name: true, churchId: true, latitude: true, longitude: true, locationSetById: true },
  });
  if (!congregation) throw new NotFoundError(tr('Igreja não encontrada'));
  return congregation;
};

/** Página da porta, antes de pedir a localização: o nome da igreja. */
const info = async (congregationId, key) => {
  const congregation = await congregationFor(congregationId, key);
  return { name: congregation.name, located: located(congregation) };
};

/** O jovem está na igreja: devolve a chamada de hoje e um bilhete de 15 minutos para marcar a presença. */
const ticket = async (body = {}, now = Date.now()) => {
  const congregation = await congregationFor(body.congregationId, body.key);
  if (!located(congregation)) throw new ValidationError(tr('O líder ainda não salvou o local desta igreja. Avise a liderança.'));
  const here = coordsOf(body);
  if (here.acc > WORST_ACCURACY_M) {
    throw new ValidationError(tr('A localização do celular está imprecisa. Ligue a localização precisa e tente de novo.'));
  }
  if (!isNear(here, { lat: congregation.latitude, lng: congregation.longitude })) {
    throw new ValidationError(tr('Você precisa estar na {0} para marcar presença.', congregation.name));
  }
  const call = await todayCall(congregation, now);
  return { rollCallId: call.id, title: trData(call.title), congregation: congregation.name, ...ticketFor(call.id, now) };
};

// Endereço → ponto no mapa. Primeiro o serviço de endereços do governo americano (Census),
// depois o OpenStreetMap. Os dois são gratuitos e não pedem chave.
const LOOKUP_TIMEOUT_MS = 8000;
const getJson = async (url) => {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), LOOKUP_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'Fourux/1.0 (https://fourux.com)' }, signal: ctrl.signal }); // idioma-ok
    if (!res.ok) return { failed: true };
    return { data: await res.json() };
  } catch {
    return { failed: true };
  } finally {
    clearTimeout(timer);
  }
};

const geocode = async (address) => {
  const census = await getJson(`https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=${encodeURIComponent(address)}&benchmark=Public_AR_Current&format=json`);
  const match = census.data?.result?.addressMatches?.[0];
  const lat = Number(match?.coordinates?.y);
  const lng = Number(match?.coordinates?.x);
  if (match && Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng, found: String(match.matchedAddress || address).slice(0, 200) };

  const osm = await getJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=us&q=${encodeURIComponent(address)}`);
  const place = Array.isArray(osm.data) ? osm.data[0] : null;
  if (place && Number.isFinite(Number(place.lat)) && Number.isFinite(Number(place.lon))) {
    return { lat: Number(place.lat), lng: Number(place.lon), found: String(place.display_name || address).slice(0, 200) };
  }
  if (census.failed && osm.failed) return { offline: true };
  return null;
};

const doorOf = (r) => ({
  id: r.id, name: r.name, key: doorKey(r.id), located: located(r), locationSetAt: r.locationSetAt,
  address: r.address || null, latitude: r.latitude, longitude: r.longitude,
});
const DOOR_SELECT = { id: true, name: true, latitude: true, longitude: true, locationSetAt: true, locationSetById: true, address: true };

// A igreja que a pessoa cuida (o auxiliar, só a dele)
const ownCongregation = async (user, congregationId) => {
  const { church, congregationId: own } = await attendanceScope(user);
  const id = String(congregationId || '');
  if (own && own !== id) throw new ForbiddenError(tr('Você só pode salvar o local da sua igreja'));
  const congregation = await prisma().congregation.findFirst({ where: { id, churchId: church.id }, select: { id: true } });
  if (!congregation) throw new NotFoundError(tr('Igreja não encontrada'));
  return id;
};

/** Painel: o QR da porta de cada igreja que a pessoa cuida. */
const list = async (user) => {
  const { church, congregationId } = await attendanceScope(user);
  const rows = await prisma().congregation.findMany({
    where: { churchId: church.id, ...(congregationId && { id: congregationId }) },
    select: DOOR_SELECT,
    orderBy: { name: 'asc' },
  });
  return rows.map(doorOf);
};

/** Painel: salva o local da igreja com a localização de quem está lá agora. */
const saveLocation = async (user, congregationId, body = {}) => {
  const id = await ownCongregation(user, congregationId);
  const here = coordsOf(body);
  if (here.acc > SAVE_ACCURACY_M) {
    throw new ValidationError(tr('A localização está imprecisa. Ligue a localização precisa, fique dentro da igreja e tente de novo.'));
  }
  const saved = await prisma().congregation.update({
    where: { id },
    data: { latitude: here.lat, longitude: here.lng, address: null, locationSetAt: new Date(), locationSetById: user.id },
    select: DOOR_SELECT,
  });
  return doorOf(saved);
};

/** Painel: salva o local da igreja pelo endereço, sem precisar ir até lá. */
const saveAddress = async (user, congregationId, body = {}) => {
  const id = await ownCongregation(user, congregationId);
  const address = typeof body.address === 'string' ? body.address.replace(/\s+/g, ' ').trim() : '';
  if (address.length < 8 || address.length > 200) throw new ValidationError(tr('Escreva o endereço completo: número, rua, cidade e estado.'));
  const place = await geocode(address);
  if (place?.offline) throw new ValidationError(tr('Não deu para procurar o endereço agora. Tente de novo daqui a pouco.'));
  if (!place) throw new ValidationError(tr('Não achei esse endereço. Confira o número, a rua, a cidade e o estado (ex.: 123 Main St, Waterbury, CT).'));
  const saved = await prisma().congregation.update({
    where: { id },
    data: { latitude: place.lat, longitude: place.lng, address: place.found, locationSetAt: new Date(), locationSetById: user.id },
    select: DOOR_SELECT,
  });
  return doorOf(saved);
};

module.exports = { info, ticket, list, saveLocation, saveAddress, geocode, doorKey, distanceM, dayOf, RADIUS_M, TIME_ZONE };
