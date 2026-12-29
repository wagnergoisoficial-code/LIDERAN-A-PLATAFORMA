// Capítulos lidos por uma pessoa: gravações livres, um MP3 por capítulo.
// Para juntar outra língua ou trocar de gravação, basta mudar a lista RECORDINGS; uma língua sem gravação
// continua com a voz do Google (tts.service).
//
// Cada capítulo toca do site de origem na primeira vez e, entretanto, o servidor guarda uma cópia no Spaces
// (o mesmo dos vídeos). Da segunda vez em diante toca da cópia. Sem Spaces, toca sempre da origem.
const spaces = require('../../shared/utils/spaces.util');
const { findBook } = require('./books');

const TIMEOUT_MS = 60000;
const MIN_BYTES = 20 * 1024;
const MAX_BYTES = 40 * 1024 * 1024;
const RETRY_MS = 10 * 60 * 1000;

const pad = (n, size) => String(n).padStart(size, '0');
// Os códigos são os mesmos da Fourux, com maiúscula só na primeira letra: JHN → Jhn, 1SA → 1Sa
const code = (id) => id.replace(/[A-Z]+/, (letters) => letters[0] + letters.slice(1).toLowerCase());

const RECORDINGS = {
  // Berean Standard Bible, a mesma tradução do texto em inglês. Áudio dedicado ao domínio público (CC0 1.0):
  // bereanbible.com/audio. São 1189 capítulos, 5,1 GB.
  en: {
    narrator: 'Bob Souer',
    folder: 'biblia/en-souer',
    source: 'https://openbible.com/audio/souer/',
    file: (book, chapter) => `BSB_${pad(book.number, 2)}_${code(book.id)}_${pad(chapter, 3)}.mp3`,
  },
};

const saved = new Set();
const failed = new Map();
const copying = new Map();
let queue = Promise.resolve();

const download = async (url, fetchImpl) => {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error' });
  if (!response.ok) throw new Error(`a origem respondeu ${response.status}`);
  const type = response.headers.get('content-type') || '';
  if (!type.startsWith('audio/')) throw new Error(`a origem enviou ${type || 'um arquivo sem tipo'}`);
  if (Number(response.headers.get('content-length') || 0) > MAX_BYTES) throw new Error('arquivo grande demais');
  const body = Buffer.from(await response.arrayBuffer());
  if (body.length < MIN_BYTES || body.length > MAX_BYTES) throw new Error(`tamanho inesperado (${body.length} bytes)`);
  return body;
};

// Uma cópia de cada vez: cada capítulo tem alguns MB, e o servidor é pequeno
const copy = (key, url, fetchImpl) => {
  if (copying.has(key) || Date.now() < (failed.get(key) || 0)) return copying.get(key) || Promise.resolve();
  const job = queue.then(async () => {
    try {
      await spaces.put(key, await download(url, fetchImpl), 'audio/mpeg');
      saved.add(key);
    } catch (error) {
      failed.set(key, Date.now() + RETRY_MS);
      console.error('Não foi possível guardar a gravação da Bíblia:', key, error?.message || error);
    } finally {
      copying.delete(key);
    }
  });
  queue = job;
  copying.set(key, job);
  return job;
};

/** { narrator, url } do capítulo na língua dada, ou null se essa língua não tiver gravação. */
const find = async (bookId, chapter, lang, { fetchImpl = fetch } = {}) => {
  const recording = RECORDINGS[lang];
  const book = findBook(bookId);
  const number = Number(chapter);
  if (!recording || !book || !Number.isInteger(number) || number < 1 || number > book.chapters) return null;
  const file = recording.file(book, number);
  const key = `${recording.folder}/${file}`;
  const fromSource = { narrator: recording.narrator, url: recording.source + file };
  if (!spaces.configured()) return fromSource;
  try {
    if (!saved.has(key) && (await spaces.head(key))?.size >= MIN_BYTES) saved.add(key);
  } catch (error) {
    console.error('Não foi possível procurar a gravação da Bíblia:', error?.message || error);
    return fromSource;
  }
  if (saved.has(key)) return { narrator: recording.narrator, url: spaces.publicUrl(key) };
  void copy(key, fromSource.url, fetchImpl);
  return fromSource;
};

/** Espera as cópias a decorrer (para os testes). */
const settled = () => queue;

module.exports = { find, settled, RECORDINGS };
