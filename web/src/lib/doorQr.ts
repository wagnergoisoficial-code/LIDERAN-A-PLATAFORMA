import QRCode from 'qrcode';
import { tr } from './i18n';

// QR fixo da porta: localização do celular e o cartaz para imprimir

export const LOCATION_DENIED = tr('Permita a localização quando o celular perguntar. Se já recusou, ative a localização para o navegador nos ajustes do celular e tente de novo.');

/** Onde o celular está agora. Recusa com 'DENIED' quando a pessoa não deixa ver a localização. */
export const whereAmI = (): Promise<{ latitude: number; longitude: number; accuracy: number }> =>
  new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error(tr('Este navegador não mostra a localização. Abra pelo Safari ou pelo Chrome.')));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy }),
      (err) => reject(new Error(err.code === 1 ? 'DENIED'
        : err.code === 3 ? tr('Demorou para achar a sua localização. Tente de novo.')
          : tr('Não deu para saber onde você está. Ligue a localização do celular e tente de novo.'))),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  });

export const doorUrl = (id: string, key: string) => `${window.location.origin}/porta/${id}?k=${encodeURIComponent(key)}`;

export const posterFileName = (name: string) =>
  `${tr('QR-porta')}-${name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'igreja'}.png`;

const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = reject;
  img.src = src;
});

// Escreve centrado, diminuindo a letra até caber na largura
const fitText = (g: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, size: number, weight = 700) => {
  let s = size;
  do {
    g.font = `${weight} ${s}px Arial, Helvetica, sans-serif`;
    s -= 4;
  } while (g.measureText(text).width > maxWidth && s > 28);
  g.fillText(text, x, y);
};

/** Cartaz A4 (1240 x 1754, 150 dpi) com o QR da porta, em PNG. */
export const doorPoster = async (name: string, url: string): Promise<string> => {
  const W = 1240;
  const H = 1754;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  if (!g) throw new Error(tr('Não foi possível montar o cartaz'));

  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#111319';
  g.fillRect(0, 0, W, 240);

  try {
    const logo = await loadImage('/icons/icon-192.png?v=2');
    g.drawImage(logo, 80, 50, 140, 140);
  } catch { /* sem logo, só o nome */ }
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = '#F5F2EC';
  g.font = '700 92px Arial, Helvetica, sans-serif';
  g.fillText('fourux', 250, 122);

  g.textAlign = 'center';
  g.fillStyle = '#111319';
  fitText(g, tr('Marque sua presença'), W / 2, 380, W - 160, 96);
  g.fillStyle = '#E8620C';
  fitText(g, name, W / 2, 490, W - 160, 76);

  const qr = await loadImage(await QRCode.toDataURL(url, { margin: 1, width: 860, errorCorrectionLevel: 'M' }));
  g.drawImage(qr, (W - 860) / 2, 570, 860, 860);

  g.fillStyle = '#111319';
  fitText(g, tr('Aponte a câmera do celular'), W / 2, 1530, W - 160, 52, 600);
  g.fillStyle = '#5B6170';
  fitText(g, tr('A presença só vale dentro da igreja'), W / 2, 1605, W - 160, 40, 400);

  return canvas.toDataURL('image/png');
};
