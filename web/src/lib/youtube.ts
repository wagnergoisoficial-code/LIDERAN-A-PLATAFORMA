import { tr } from './i18n';
// Links do YouTube: a mesma leitura do backend (watch, youtu.be, shorts, embed e live)
export const youtubeId = (link: string) => {
  try {
    const url = new URL(link.trim());
    const id = url.hostname === 'youtu.be'
      ? url.pathname.slice(1)
      : url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|embed|live)\/([^/?]+)/)?.[1];
    return /youtube\.com$|youtu\.be$|youtube-nocookie\.com$/.test(url.hostname) && /^[\w-]{11}$/.test(id || '') ? id! : null;
  } catch {
    return null;
  }
};

export const youtubeThumbnail = (sourceId: string) => `https://i.ytimg.com/vi/${sourceId}/hqdefault.jpg`;
// playsinline: no iPhone o vídeo toca dentro do cartão, sem abrir outra tela
export const youtubeEmbed = (sourceId: string) => `https://www.youtube-nocookie.com/embed/${sourceId}?autoplay=1&rel=0&playsinline=1&modestbranding=1`;

// Anúncio é só da liderança e de quem ela liberou
export const VIDEO_CATEGORIES = { anuncio: tr('Anúncio'), culto: tr('Culto'), louvor: tr('Louvor') } as const;
export type VideoCategory = keyof typeof VIDEO_CATEGORIES;

// upload: o envio direto do celular está ligado (há onde guardar os vídeos)
export interface VideoRights { direct: boolean; announce: boolean; pin: boolean; manage?: boolean; upload?: boolean }
export const LEADER_VIDEO_RIGHTS: VideoRights = { direct: true, announce: true, pin: true, manage: true };
export const NO_VIDEO_RIGHTS: VideoRights = { direct: false, announce: false, pin: false, manage: false };
