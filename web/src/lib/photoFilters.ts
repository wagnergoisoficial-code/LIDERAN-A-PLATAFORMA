import { tr } from './i18n';
// Filtros de cor das fotos (post e story). Feitos pixel a pixel no canvas,
// para a foto sair igual no iPhone e no Android (o filtro do canvas não funciona em todo Safari).
export interface PhotoFilter {
  id: string; name: string;
  s?: number;      // saturação (1 = igual)
  c?: number;      // contraste (1 = igual)
  b?: number;      // brilho (1 = igual)
  warm?: number;   // + quente (mais vermelho, menos azul) / − frio
  gray?: boolean;  // preto e branco
  sepia?: number;  // 0 a 1
  lift?: number;   // pretos lavados, efeito "foto antiga" (0 a 60)
  vig?: number;    // escurece as bordas (0 a 1)
}

export const PHOTO_FILTERS: PhotoFilter[] = [
  { id: 'original', name: tr('Original') },
  { id: 'vivo', name: tr('Vivo'), s: 1.35, c: 1.12, b: 1.03 },
  { id: 'quente', name: tr('Quente'), s: 1.1, c: 1.05, b: 1.03, warm: 18 },
  { id: 'dourado', name: tr('Dourado'), s: 1.15, c: 1.08, b: 1.05, warm: 28, vig: 0.35 },
  { id: 'frio', name: tr('Frio'), s: 0.95, c: 1.06, warm: -18 },
  { id: 'suave', name: tr('Suave'), s: 0.82, c: 0.88, b: 1.05, lift: 24 },
  { id: 'retro', name: tr('Retrô'), sepia: 0.4, c: 1, lift: 20, vig: 0.3 },
  { id: 'pb', name: tr('P&B'), gray: true, c: 1.2 },
  { id: 'noite', name: tr('Noite'), s: 0.9, c: 1.15, b: 0.9, warm: -14, vig: 0.5 },
];

export const filterOf = (id: string) => PHOTO_FILTERS.find(f => f.id === id) || PHOTO_FILTERS[0];
export const isOriginal = (id: string) => filterOf(id).id === 'original';

const clamp = (x: number) => (x < 0 ? 0 : x > 255 ? 255 : x);

/** Aplica o filtro nos pixels (em lugar). */
export const applyFilter = (img: ImageData, f: PhotoFilter) => {
  if (f.id === 'original') return img;
  const { data, width, height } = img;
  const s = f.s ?? 1, c = f.c ?? 1, b = f.b ?? 1, warm = f.warm ?? 0, sepia = f.sepia ?? 0, lift = f.lift ?? 0, vig = f.vig ?? 0;
  const keep = (255 - lift) / 255;
  const cx = width / 2, cy = height / 2, maxD = cx * cx + cy * cy;
  for (let y = 0; y < height; y++) {
    const dy = (y - cy) * (y - cy);
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      let r = data[i], g = data[i + 1], bl = data[i + 2];
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      if (f.gray) { r = g = bl = lum; } else if (s !== 1) { r = lum + (r - lum) * s; g = lum + (g - lum) * s; bl = lum + (bl - lum) * s; }
      if (sepia) {
        const sr = 0.393 * r + 0.769 * g + 0.189 * bl, sg = 0.349 * r + 0.686 * g + 0.168 * bl, sb = 0.272 * r + 0.534 * g + 0.131 * bl;
        r += (sr - r) * sepia; g += (sg - g) * sepia; bl += (sb - bl) * sepia;
      }
      r = ((r - 128) * c + 128) * b; g = ((g - 128) * c + 128) * b; bl = ((bl - 128) * c + 128) * b;
      if (warm) { r += warm; g += warm * 0.25; bl -= warm; }
      if (lift) { r = lift + clamp(r) * keep; g = lift + clamp(g) * keep; bl = lift + clamp(bl) * keep; }
      if (vig) {
        const k = 1 - vig * (((x - cx) * (x - cx) + dy) / maxD);
        r *= k; g *= k; bl *= k;
      }
      data[i] = clamp(r); data[i + 1] = clamp(g); data[i + 2] = clamp(bl);
    }
  }
  return img;
};

// A foto aberta fica guardada enquanto o jovem troca de filtro
const opened = new WeakMap<Blob, Promise<HTMLImageElement>>();
export const openPhoto = (file: Blob): Promise<HTMLImageElement> => {
  let p = opened.get(file);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('foto')); };
      img.src = url;
    });
    opened.set(file, p);
  }
  return p;
};

/** Desenha a foto com o filtro, no máximo maxSide px no lado maior (square: recorte quadrado do centro). */
export const drawFiltered = (img: HTMLImageElement, f: PhotoFilter, maxSide: number, square = false) => {
  const w = img.naturalWidth, h = img.naturalHeight;
  const side = Math.min(w, h);
  const sw = square ? side : w, sh = square ? side : h;
  const k = Math.min(1, maxSide / Math.max(sw, sh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sw * k));
  canvas.height = Math.max(1, Math.round(sh * k));
  const ctx = canvas.getContext('2d')!;
  // Fundo branco: PNG com transparência não fica preto no JPEG
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, square ? (w - side) / 2 : 0, square ? (h - side) / 2 : 0, sw, sh, 0, 0, canvas.width, canvas.height);
  if (f.id !== 'original') ctx.putImageData(applyFilter(ctx.getImageData(0, 0, canvas.width, canvas.height), f), 0, 0);
  return canvas;
};

/** A foto final, com o filtro, em JPEG. */
export const filterPhoto = async (file: Blob, id: string, maxSide: number, quality: number, name = 'foto.jpg'): Promise<File> => {
  const canvas = drawFiltered(await openPhoto(file), filterOf(id), maxSide);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('foto'))), 'image/jpeg', quality));
  return new File([blob], name, { type: 'image/jpeg' });
};
