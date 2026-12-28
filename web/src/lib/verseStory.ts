import { tr } from './i18n';
// Versículo em imagem vertical (1080×1920), pronta para o story do Instagram ou o status do WhatsApp.
// Desenhada no próprio aparelho: o texto não sai do telemóvel até a pessoa decidir partilhar.

export interface StoryTheme { id: string; label: string; from: string; to: string; glow: string; text: string; accent: string }

export const STORY_THEMES: StoryTheme[] = [
  { id: 'noite', label: tr('Noite'), from: '#0b1023', to: '#2a1b5c', glow: 'rgba(129, 140, 248, 0.35)', text: '#f8fafc', accent: '#c7d2fe' },
  { id: 'aurora', label: tr('Aurora'), from: '#3b0a45', to: '#c2410c', glow: 'rgba(251, 191, 36, 0.35)', text: '#fff7ed', accent: '#fde68a' },
  { id: 'mar', label: tr('Mar'), from: '#042f2e', to: '#0e7490', glow: 'rgba(94, 234, 212, 0.3)', text: '#f0fdfa', accent: '#99f6e4' },
  { id: 'papel', label: tr('Papel'), from: '#f5efe3', to: '#e7dcc6', glow: 'rgba(255, 255, 255, 0.6)', text: '#1c1917', accent: '#92400e' },
];

const W = 1080;
const H = 1920;
const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, "Times New Roman", serif';
const SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';

const wrap = (ctx: CanvasRenderingContext2D, text: string, width: number) => {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
};

/** Desenha a imagem e devolve-a em PNG. */
export const renderVerseStory = async (text: string, reference: string, theme: StoryTheme): Promise<Blob> => {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, W * 0.4, H);
  bg.addColorStop(0, theme.from);
  bg.addColorStop(1, theme.to);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.75, H * 0.22, 0, W * 0.75, H * 0.22, W * 0.9);
  glow.addColorStop(0, theme.glow);
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Aspas grandes e discretas
  ctx.fillStyle = theme.accent;
  ctx.globalAlpha = 0.35;
  ctx.font = `bold 260px ${SERIF}`;
  ctx.textBaseline = 'top';
  ctx.fillText('“', 96, 250);
  ctx.globalAlpha = 1;

  // O versículo: a letra encolhe até caber na área do meio
  const quote = text.trim();
  const maxWidth = W - 2 * 120;
  const maxHeight = H * 0.5;
  let size = 76;
  let lines: string[] = [];
  for (; size >= 34; size -= 2) {
    ctx.font = tr('500 {0}px {1}', size, SERIF);
    lines = wrap(ctx, quote, maxWidth);
    if (lines.length * size * 1.38 <= maxHeight) break;
  }
  const lineHeight = size * 1.38;
  const blockHeight = lines.length * lineHeight;
  const top = Math.max(540, (H - blockHeight) / 2 - 40);
  ctx.fillStyle = theme.text;
  ctx.textBaseline = 'alphabetic';
  lines.forEach((line, i) => ctx.fillText(line, 120, top + (i + 1) * lineHeight - lineHeight * 0.28));

  // Referência, com um traço antes
  const refY = top + blockHeight + 90;
  ctx.fillStyle = theme.accent;
  ctx.fillRect(120, refY - 16, 64, 5);
  ctx.font = `600 44px ${SANS}`;
  ctx.fillText(reference, 210, refY);

  // Marca no rodapé
  ctx.font = `700 40px ${SANS}`;
  ctx.fillStyle = theme.text;
  ctx.globalAlpha = 0.9;
  ctx.fillText(tr('Fourux'), 120, H - 170);
  ctx.globalAlpha = 0.65;
  ctx.font = `400 32px ${SANS}`;
  ctx.fillText(tr('Leia a Bíblia com a sua comunidade · fourux.com'), 120, H - 120);
  ctx.globalAlpha = 1;

  return new Promise((resolve, reject) =>
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error(tr('Não foi possível criar a imagem.')))), 'image/png'));
};

/** Abre a partilha do telemóvel (Instagram, WhatsApp…); onde não há, descarrega a imagem. */
export const shareVerseStory = async (blob: Blob, reference: string) => {
  const name = tr('{0}.png', reference.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, ''));
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: reference });
      return 'shared';
    } catch (error: any) {
      if (error?.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
};
