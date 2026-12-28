import { tr } from './i18n';
// Vídeo do celular: ler o arquivo, tirar a capa de um quadro e enviar com o progresso

export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;

const BY_EXTENSION: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', m4v: 'video/x-m4v' };
const ACCEPTED = new Set(Object.values(BY_EXTENSION));

/** Tipo do vídeo pelo navegador ou pela extensão (alguns Android mandam o tipo vazio). */
export const videoTypeOf = (file: File) => {
  const type = (file.type || '').toLowerCase();
  if (ACCEPTED.has(type)) return type;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return BY_EXTENSION[ext] || null;
};

export interface LocalVideo {
  file: File; url: string; contentType: string;
  portrait: boolean; duration: number; thumb: Blob | null;
}

export const formatDuration = (seconds: number) => {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const once = (el: HTMLVideoElement, event: string, ms = 8000) => new Promise<void>((resolve, reject) => {
  const timer = setTimeout(() => { cleanup(); reject(new Error('timeout')); }, ms);
  const ok = () => { cleanup(); resolve(); };
  const fail = () => { cleanup(); reject(new Error('error')); };
  const cleanup = () => { clearTimeout(timer); el.removeEventListener(event, ok); el.removeEventListener('error', fail); };
  el.addEventListener(event, ok);
  el.addEventListener('error', fail);
});

/** Lê o vídeo escolhido: se é em pé, a duração e uma foto de um quadro para a capa. */
export const readLocalVideo = async (file: File, contentType: string): Promise<LocalVideo> => {
  const url = URL.createObjectURL(file);
  const base: LocalVideo = { file, url, contentType, portrait: false, duration: 0, thumb: null };
  const el = document.createElement('video');
  el.muted = true;
  el.playsInline = true;
  el.preload = 'auto';
  el.src = url;
  try {
    await once(el, 'loadeddata');
    const w = el.videoWidth;
    const h = el.videoHeight;
    base.portrait = h > w;
    base.duration = Number.isFinite(el.duration) ? el.duration : 0;
    // Um quadro logo no começo (o primeiro costuma ser preto)
    const at = Math.min(1, base.duration ? base.duration / 3 : 0.5);
    if (at > 0) {
      el.currentTime = at;
      await once(el, 'seeked').catch(() => {});
    }
    if (w && h) {
      const scale = Math.min(1, 720 / Math.max(w, h));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      canvas.getContext('2d')?.drawImage(el, 0, 0, canvas.width, canvas.height);
      base.thumb = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.8));
    }
  } catch {
    // Sem capa: o vídeo ainda pode ser enviado
  } finally {
    el.removeAttribute('src');
    el.load();
  }
  return base;
};

/** Envia o arquivo para o link assinado, contando o progresso (0 a 100). */
export const putFile = (url: string, body: Blob, contentType: string, onProgress?: (pct: number) => void) =>
  new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', contentType);
    if (onProgress) xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.min(100, Math.round((e.loaded / e.total) * 100))); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(tr('O envio do vídeo falhou. Tente de novo.'))));
    xhr.onerror = () => reject(new Error(tr('A internet caiu durante o envio do vídeo. Tente de novo.')));
    xhr.send(body);
  });
