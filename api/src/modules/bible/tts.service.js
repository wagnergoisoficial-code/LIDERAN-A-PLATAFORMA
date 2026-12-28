// Leitura da Bíblia com voz humana (Google Cloud Text-to-Speech, vozes Chirp 3 HD).
// O capítulo é lido em partes: a primeira é curta (a voz começa em poucos segundos) e as seguintes
// gravam-se enquanto a anterior toca. Cada parte é gravada na primeira vez que alguém a ouve e fica
// guardada na base de dados para todos. (Um capítulo inteiro de uma vez levava mais de 30 s no Google.)
// Sem GOOGLE_TTS_API_KEY, ou com o limite do mês gasto, o Ouvir avisa que a voz não está disponível.
const { getPrismaClient } = require('../../config/database');
const config = require('../../config/environment');
const { AppError, ValidationError } = require('../../shared/errors/AppError');
const { getChapter } = require('./bible-text');
const { tr, currentLang } = require('../../shared/i18n');

const ENDPOINT = 'https://texttospeech.googleapis.com/v1/text:synthesize';
// O Google aceita até 5000 bytes por pedido: fica margem para não falhar
const CHUNK_BYTES = 4500;
const PARALLEL = 3;
const TIMEOUT_MS = 45000;
// Tamanho das partes (letras): a primeira curta, para a voz começar depressa
const FIRST_PART_CHARS = 450;
const PART_CHARS = 1300;

class TtsUnavailableError extends AppError {
  constructor(message, code) {
    super(message, 503, code);
    this.name = 'TtsUnavailableError';
  }
}

const settings = () => config.bible;
// Cada idioma tem a sua voz (e, por isso, o seu áudio guardado)
const currentVoice = () => (currentLang() === 'en' ? settings().ttsVoiceEnglish : settings().ttsVoice);
const isEnabled = () => Boolean(settings().ttsApiKey);
const monthKey = (date = new Date()) => date.toISOString().slice(0, 7);

/** Texto lido: "João, capítulo 3." seguido dos versículos. */
const chapterScript = (found) => [tr('{0}, capítulo {1}.', found.book.name, found.chapter), ...found.verses.map((v) => v.text)];

/** Junta os trechos em pedidos de até `limit` bytes, sem cortar versículos (só os enormes, entre palavras). */
const splitForSynthesis = (parts, limit = CHUNK_BYTES) => {
  const bytes = (text) => Buffer.byteLength(text, 'utf8');
  const pieces = parts.flatMap((part) => {
    if (bytes(part) <= limit) return [part];
    const out = [];
    let current = '';
    for (const word of part.split(/\s+/)) {
      const next = current ? `${current} ${word}` : word;
      if (bytes(next) > limit && current) {
        out.push(current);
        current = word;
      } else {
        current = next;
      }
    }
    if (current) out.push(current);
    return out;
  });

  const chunks = [];
  let current = '';
  for (const piece of pieces) {
    const next = current ? `${current} ${piece}` : piece;
    if (bytes(next) > limit && current) {
      chunks.push(current);
      current = piece;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks;
};

/** Partes do capítulo: [{ start, end }] sobre o roteiro (0 = título), sem cortar versículos. */
const planParts = (script) => {
  const parts = [];
  let start = 0;
  let chars = 0;
  for (let i = 0; i < script.length; i += 1) {
    const limit = parts.length === 0 ? FIRST_PART_CHARS : PART_CHARS;
    // A primeira parte leva sempre o título e o primeiro versículo
    const minimum = parts.length === 0 ? 2 : 1;
    if (i - start >= minimum && chars + script[i].length + 1 > limit) {
      parts.push({ start, end: i });
      start = i;
      chars = 0;
    }
    chars += script[i].length + 1;
  }
  if (start < script.length) parts.push({ start, end: script.length });
  return parts;
};

const findChapter = (bookId, chapter) => {
  const found = getChapter(bookId, chapter);
  if (!found) throw new ValidationError(tr('Livro ou capítulo inválido.'));
  return found;
};

/** Que versículos cada parte lê (a parte 0 começa com o título). */
const getChapterPlan = (bookId, chapter) => {
  const found = findChapter(bookId, chapter);
  const verses = found.verses.map((v) => v.verse);
  return {
    parts: planParts(chapterScript(found)).map(({ start, end }) => ({
      from: verses[Math.max(start - 1, 0)],
      to: verses[end - 2],
    })),
  };
};

const transient = (error) => error?.name === 'TimeoutError' || error?.name === 'AbortError' || error?.retry === true
  || error?.code === 'ECONNRESET' || error?.cause?.code === 'ECONNRESET' || error instanceof TypeError;

const synthesizeChunk = async (text, fetchImpl, attempt = 1) => {
  try {
    return await synthesizeOnce(text, fetchImpl);
  } catch (error) {
    // Uma falha passageira (demora, rede, Google ocupado) tenta mais uma vez
    if (attempt < 2 && transient(error)) return synthesizeChunk(text, fetchImpl, attempt + 1);
    if (error instanceof TtsUnavailableError) throw error;
    console.error('Voz do Google não respondeu:', error?.name || '', error?.message || error);
    throw new TtsUnavailableError(tr('A voz não está disponível agora.'), 'TTS_FAILED');
  }
};

const synthesizeOnce = async (text, fetchImpl) => {
  const { ttsApiKey, ttsSpeakingRate } = settings();
  const voice = currentVoice();
  const response = await fetchImpl(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': ttsApiKey },
    body: JSON.stringify({
      input: { text },
      voice: { languageCode: voice.split('-').slice(0, 2).join('-'), name: voice },
      audioConfig: { audioEncoding: 'MP3', ...(ttsSpeakingRate && { speakingRate: ttsSpeakingRate }) },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    let detail = '';
    try { detail = (await response.json())?.error?.message || ''; } catch { /* sem corpo */ }
    console.error(`Voz do Google respondeu ${response.status}: ${detail}`);
    const error = new TtsUnavailableError(tr('A voz não está disponível agora.'), 'TTS_FAILED');
    error.retry = response.status === 429 || response.status >= 500;
    throw error;
  }
  const data = await response.json();
  if (!data?.audioContent) throw new TtsUnavailableError(tr('A voz não está disponível agora.'), 'TTS_FAILED');
  return Buffer.from(data.audioContent, 'base64');
};

// Vários trechos ao mesmo tempo, mas poucos, para não abusar do serviço
const synthesizeAll = async (chunks, fetchImpl) => {
  const results = new Array(chunks.length);
  let next = 0;
  const worker = async () => {
    while (next < chunks.length) {
      const index = next++;
      results[index] = await synthesizeChunk(chunks[index], fetchImpl);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, chunks.length) }, worker));
  return results;
};

const addUsage = (chars) => {
  const month = monthKey();
  return getPrismaClient().bibleTtsUsage.upsert({
    where: { month },
    update: { chars: { increment: chars } },
    create: { month, chars },
  });
};

const usedThisMonth = async () =>
  (await getPrismaClient().bibleTtsUsage.findUnique({ where: { month: monthKey() } }))?.chars || 0;

// Guarda no máximo BIBLE_AUDIO_CACHE_MB: apaga primeiro os capítulos ouvidos há mais tempo
const trimCache = async () => {
  const prisma = getPrismaClient();
  const limit = settings().audioCacheMb * 1024 * 1024;
  let total = (await prisma.bibleAudio.aggregate({ _sum: { size: true } }))._sum.size || 0;
  if (total <= limit) return;
  const oldest = await prisma.bibleAudio.findMany({ select: { id: true, size: true }, orderBy: { lastUsedAt: 'asc' }, take: 200 });
  const remove = [];
  for (const item of oldest) {
    if (total <= limit) break;
    remove.push(item.id);
    total -= item.size;
  }
  if (remove.length) await prisma.bibleAudio.deleteMany({ where: { id: { in: remove } } });
};

const inFlight = new Map();

const record = async (found, voice, part, fetchImpl) => {
  const prisma = getPrismaClient();
  const script = chapterScript(found);
  const { start, end } = planParts(script)[part];
  const items = script.slice(start, end);
  const chars = items.join(' ').length;
  if ((await usedThisMonth()) + chars > settings().ttsMonthlyChars) {
    throw new TtsUnavailableError(tr('O limite de leituras com voz deste mês acabou.'), 'TTS_LIMIT');
  }

  const audio = Buffer.concat(await synthesizeAll(splitForSynthesis(items), fetchImpl));
  await addUsage(chars);

  try {
    await prisma.bibleAudio.create({
      data: { book: found.book.id, chapter: found.chapter, part, voice, chars, mimeType: 'audio/mpeg', size: audio.length, data: audio },
    });
  } catch (error) {
    // Outro servidor gravou a mesma parte ao mesmo tempo: fica o que já lá está
    if (error?.code !== 'P2002') throw error;
  }
  trimCache().catch((error) => console.error('Não foi possível limpar os áudios antigos da Bíblia:', error));
  return { mimeType: 'audio/mpeg', data: audio };
};

/** Áudio de uma parte do capítulo ({ mimeType, data }). Grava-a se ainda não existir. */
const getChapterAudio = async (bookId, chapter, { part = 0, fetchImpl = fetch } = {}) => {
  const found = findChapter(bookId, chapter);
  const index = Number(part);
  if (!Number.isInteger(index) || index < 0 || index >= planParts(chapterScript(found)).length) {
    throw new ValidationError(tr('Parte do capítulo inválida.'));
  }
  if (!isEnabled()) throw new TtsUnavailableError(tr('A voz do servidor não está ligada.'), 'TTS_OFF');

  const voice = currentVoice();
  const prisma = getPrismaClient();
  const where = { book_chapter_voice_part: { book: found.book.id, chapter: found.chapter, voice, part: index } };
  const saved = await prisma.bibleAudio.findUnique({ where, select: { id: true, mimeType: true, data: true, lastUsedAt: true } });
  if (saved) {
    // Marca que foi ouvido (no máximo uma vez por hora, para não escrever na base a cada pedido)
    if (Date.now() - new Date(saved.lastUsedAt).getTime() > 60 * 60 * 1000) {
      prisma.bibleAudio.update({ where: { id: saved.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
    }
    return { mimeType: saved.mimeType, data: Buffer.from(saved.data) };
  }

  const key = `${found.book.id}:${found.chapter}:${index}:${voice}`;
  if (!inFlight.has(key)) {
    inFlight.set(key, record(found, voice, index, fetchImpl).finally(() => inFlight.delete(key)));
  }
  return inFlight.get(key);
};

module.exports = { getChapterAudio, getChapterPlan, planParts, splitForSynthesis, chapterScript, isEnabled, TtsUnavailableError };
