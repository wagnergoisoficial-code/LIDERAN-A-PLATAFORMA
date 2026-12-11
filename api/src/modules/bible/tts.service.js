// Leitura da Bíblia com voz humana (Google Cloud Text-to-Speech, vozes Chirp 3 HD).
// Cada capítulo é gravado na primeira vez que alguém o ouve e fica guardado na base de dados para todos.
// Sem GOOGLE_TTS_API_KEY, ou com o limite do mês gasto, o Ouvir avisa que a voz não está disponível.
const { getPrismaClient } = require('../../config/database');
const config = require('../../config/environment');
const { AppError, ValidationError } = require('../../shared/errors/AppError');
const { getChapter } = require('./bible-text');

const ENDPOINT = 'https://texttospeech.googleapis.com/v1/text:synthesize';
// O Google aceita até 5000 bytes por pedido: fica margem para não falhar
const CHUNK_BYTES = 4500;
const PARALLEL = 3;
const TIMEOUT_MS = 30000;

class TtsUnavailableError extends AppError {
  constructor(message, code) {
    super(message, 503, code);
    this.name = 'TtsUnavailableError';
  }
}

const settings = () => config.bible;
const isEnabled = () => Boolean(settings().ttsApiKey);
const monthKey = (date = new Date()) => date.toISOString().slice(0, 7);

/** Texto lido: "João, capítulo 3." seguido dos versículos. */
const chapterScript = (found) => [`${found.book.name}, capítulo ${found.chapter}.`, ...found.verses.map((v) => v.text)];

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

const synthesizeChunk = async (text, fetchImpl) => {
  const { ttsApiKey, ttsVoice, ttsSpeakingRate } = settings();
  const response = await fetchImpl(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': ttsApiKey },
    body: JSON.stringify({
      input: { text },
      voice: { languageCode: 'pt-BR', name: ttsVoice },
      audioConfig: { audioEncoding: 'MP3', ...(ttsSpeakingRate && { speakingRate: ttsSpeakingRate }) },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    let detail = '';
    try { detail = (await response.json())?.error?.message || ''; } catch { /* sem corpo */ }
    console.error(`Voz do Google respondeu ${response.status}: ${detail}`);
    throw new TtsUnavailableError('A voz não está disponível agora.', 'TTS_FAILED');
  }
  const data = await response.json();
  if (!data?.audioContent) throw new TtsUnavailableError('A voz não está disponível agora.', 'TTS_FAILED');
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

const record = async (found, voice, fetchImpl) => {
  const prisma = getPrismaClient();
  const script = chapterScript(found);
  const chars = script.join(' ').length;
  if ((await usedThisMonth()) + chars > settings().ttsMonthlyChars) {
    throw new TtsUnavailableError('O limite de leituras com voz deste mês acabou.', 'TTS_LIMIT');
  }

  const audio = Buffer.concat(await synthesizeAll(splitForSynthesis(script), fetchImpl));
  await addUsage(chars);

  try {
    await prisma.bibleAudio.create({
      data: { book: found.book.id, chapter: found.chapter, voice, chars, mimeType: 'audio/mpeg', size: audio.length, data: audio },
    });
  } catch (error) {
    // Outro servidor gravou o mesmo capítulo ao mesmo tempo: fica o que já lá está
    if (error?.code !== 'P2002') throw error;
  }
  trimCache().catch((error) => console.error('Não foi possível limpar os áudios antigos da Bíblia:', error));
  return { mimeType: 'audio/mpeg', data: audio };
};

/** Áudio do capítulo ({ mimeType, data }). Grava-o se ainda não existir. */
const getChapterAudio = async (bookId, chapter, { fetchImpl = fetch } = {}) => {
  const found = getChapter(bookId, chapter);
  if (!found) throw new ValidationError('Livro ou capítulo inválido.');
  if (!isEnabled()) throw new TtsUnavailableError('A voz do servidor não está ligada.', 'TTS_OFF');

  const voice = settings().ttsVoice;
  const prisma = getPrismaClient();
  const where = { book_chapter_voice: { book: found.book.id, chapter: found.chapter, voice } };
  const saved = await prisma.bibleAudio.findUnique({ where, select: { id: true, mimeType: true, data: true, lastUsedAt: true } });
  if (saved) {
    // Marca que foi ouvido (no máximo uma vez por hora, para não escrever na base a cada pedido)
    if (Date.now() - new Date(saved.lastUsedAt).getTime() > 60 * 60 * 1000) {
      prisma.bibleAudio.update({ where: { id: saved.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
    }
    return { mimeType: saved.mimeType, data: Buffer.from(saved.data) };
  }

  const key = `${found.book.id}:${found.chapter}:${voice}`;
  if (!inFlight.has(key)) {
    inFlight.set(key, record(found, voice, fetchImpl).finally(() => inFlight.delete(key)));
  }
  return inFlight.get(key);
};

module.exports = { getChapterAudio, splitForSynthesis, chapterScript, isEnabled, TtsUnavailableError };
