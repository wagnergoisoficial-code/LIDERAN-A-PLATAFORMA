import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import PhotoFilters, { useFilteredPreview } from './PhotoFilters';
import { filterPhoto, isOriginal } from '../lib/photoFilters';
import { TagField, TagPerson } from './Tags';
import { panelsOf } from '../lib/cargos';
import UIkit from 'uikit';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCommunity, announceFeedChange } from '../lib/community';
import { youtubeId, youtubeThumbnail, VIDEO_CATEGORIES, VideoCategory, VideoRights, LEADER_VIDEO_RIGHTS, NO_VIDEO_RIGHTS } from '../lib/youtube';
import { celebrate } from '../lib/motion';
import { BACKGROUNDS, BackgroundKey, fitsColor, MAX_COLORED } from '../lib/backgrounds';
import { EventFields, EventDraft, EMPTY_EVENT, eventPayload } from './EventForm';
import Avatar from './Avatar';
import Icon from './Icon';
import Modal from './Modal';
import Chips from './Chips';
import { versesOfTheDay, quoteVerse, Verse } from '../lib/verses';
import { SECTORS, Sector } from '../lib/sectors';
import { LocalVideo, MAX_VIDEO_BYTES, formatDuration, putFile, readLocalVideo, videoTypeOf } from '../lib/videoUpload';

// Tudo o que se publica vai para o feed
type Kind = 'post' | 'video' | 'prayer' | 'donation' | 'devotional' | 'event' | 'poll';
export type ComposerStart = Kind | 'photo';

const KINDS: { value: Kind; label: string; leader?: boolean }[] = [
  { value: 'post', label: 'Publicação' },
  { value: 'video', label: 'Vídeo' },
  { value: 'prayer', label: 'Oração' },
  { value: 'donation', label: 'Doação' },
  { value: 'devotional', label: 'Devocional', leader: true },
  { value: 'event', label: 'Encontro', leader: true },
  { value: 'poll', label: 'Enquete', leader: true },
];

interface Draft {
  kind: Kind;
  content: string;
  title: string;
  verse: string;
  url: string;
  category: VideoCategory;
  place: string;
  coords: { latitude: number; longitude: number } | null;
  question: string;
  options: string[];
  expiresAt: string;
  event: EventDraft;
  // Cor de fundo de um texto curto ou de um pedido de oração
  background: BackgroundKey;
  // Pedido de oração sem mostrar o nome (só a liderança vê)
  anonymous: boolean;
  // Vídeo da liderança fixado no topo do feed
  pin: boolean;
}

const EMPTY_DRAFT: Draft = {
  kind: 'post', content: '', title: '', verse: '', url: '', category: 'culto', place: '', coords: null,
  question: '', options: ['', ''], expiresAt: '', event: EMPTY_EVENT, background: 'azul', anonymous: false, pin: false,
};
const MAX_CONTENT = 5000;
const MAX_IMAGE = 5 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

// Rascunho: o texto fica na sessão do navegador e a foto em memória, até publicar
const draftKey = (userId: string) => `lidera:rascunho:${userId}`;
let draftImage: { owner: string; file: File } | null = null;

const readDraft = (userId: string): Draft => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey(userId)) || '{}');
    return { ...EMPTY_DRAFT, ...saved, event: { ...EMPTY_EVENT, ...(saved.event || {}) } };
  } catch {
    return EMPTY_DRAFT;
  }
};

const isEmptyDraft = (d: Draft) =>
  !d.content.trim() && !d.title.trim() && !d.verse.trim() && !d.url.trim() && !d.place.trim() && !d.coords
  && !d.question.trim() && d.options.every(o => !o.trim()) && !d.event.title.trim() && !d.event.startDate;

const writeDraft = (userId: string, draft: Draft) => {
  try {
    if (isEmptyDraft(draft)) sessionStorage.removeItem(draftKey(userId));
    else sessionStorage.setItem(draftKey(userId), JSON.stringify(draft));
  } catch { /* sem armazenamento: o rascunho dura até fechar */ }
};

const Optional = () => <span className="faint" style={{ fontWeight: 400 }}> (opcional)</span>;

// Círculos de cor (como no estado do WhatsApp); "Sem cor" deixa o texto normal
const Swatches: React.FC<{ value: BackgroundKey; onChange: (key: BackgroundKey) => void }> = ({ value, onChange }) => (
  <div className="swatches" role="group" aria-label="Cor de fundo">
    <span className="swatches-label" aria-hidden="true">Cor</span>
    <button type="button" aria-pressed={value === 'none'} aria-label="Sem cor" title="Sem cor"
      className="swatch is-none" onClick={() => onChange('none')} />
    {BACKGROUNDS.map(b => (
      <button key={b.key} type="button" aria-pressed={value === b.key} aria-label={`Fundo ${b.label.toLowerCase()}`} title={b.label}
        className="swatch" style={{ background: b.color }} onClick={() => onChange(b.key)} />
    ))}
  </div>
);

interface ComposerProps {
  start?: ComposerStart;
  // Postar em nome do setor (de dentro do painel): só publicação, sem pontos
  sector?: Sector;
  // Texto já escrito (por exemplo, um versículo da Bíblia para compartilhar)
  initialContent?: string;
  onPublished?: () => void;
}

/** Formulário de publicar no feed: publicação, vídeo, oração, doação e, para líderes, devocional, encontro e enquete. */
export const Composer: React.FC<ComposerProps> = ({ start, sector, initialContent, onPublished }) => {
  const { user } = useAuth();
  const { community } = useCommunity();
  // O rascunho do setor fica separado do rascunho pessoal
  const userId = user?.id ? (sector ? `${user.id}:${sector}` : user.id) : '';
  const isLeader = user?.role === 'leader' || user?.role === 'admin';
  const sectorInfo = sector ? SECTORS[sector] : null;
  // Quem tem cargo também marca encontros (ensaios, reuniões)
  const kinds = sector ? KINDS.filter(k => k.value === 'post')
    : KINDS.filter(k => !k.leader || isLeader || (k.value === 'event' && panelsOf(user).length > 0) || (k.value === 'devotional' && panelsOf(user).includes('vertice')));
  const [draft, setDraft] = useState<Draft>(() => {
    const saved = readDraft(userId);
    if (initialContent) {
      return { ...saved, kind: 'post', content: saved.content.trim() ? `${saved.content.trim()}\n\n${initialContent}` : initialContent };
    }
    const kind = start === 'photo' ? 'post' : start || saved.kind;
    return { ...saved, kind: kinds.some(k => k.value === kind) ? kind : 'post' };
  });
  const [image, setImage] = useState<File | null>(() => (draftImage?.owner === userId ? draftImage.file : null));
  const [preview, setPreview] = useState<string | null>(null);
  // Filtro de cor da foto: a prévia mostra na hora; a foto sai com o filtro ao publicar
  const [photoFilter, setPhotoFilter] = useState('original');
  // Pessoas marcadas (publicação e vídeo): cada uma recebe aviso
  const [tagged, setTagged] = useState<TagPerson[]>([]);
  const tagIds = tagged.length ? JSON.stringify(tagged.map(p => p.id)) : undefined;
  const canFilter = !!image && image.type !== 'image/gif';
  const filtered = useFilteredPreview(canFilter ? image : null, photoFilter);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Atalhos que abrem a câmera direto (o atributo capture pula o menu Fototeca/Arquivos)
  const cameraPhoto = useRef<HTMLInputElement>(null);
  const cameraVideo = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);

  // Versículos do dia para colar na publicação (mudam todos os dias)
  const [verses, setVerses] = useState<Verse[]>([]);
  useEffect(() => {
    let alive = true;
    versesOfTheDay().then((list) => { if (alive) setVerses(list); });
    return () => { alive = false; };
  }, []);

  const set = (patch: Partial<Draft>) => {
    setError(null);
    setDraft(prev => ({ ...prev, ...patch }));
  };

  // Vídeo: todos postam direto; anúncio e o aviso no celular são da liderança e de quem ela liberou
  const [videoRights, setVideoRights] = useState<VideoRights | null>(isLeader && user?.churchId ? LEADER_VIDEO_RIGHTS : null);
  useEffect(() => {
    if (draft.kind !== 'video' || (videoRights && videoRights.upload !== undefined)) return;
    let alive = true;
    api.getVideoRights().then(res => { if (alive) setVideoRights(res.data || NO_VIDEO_RIGHTS); }).catch(() => { if (alive) setVideoRights(NO_VIDEO_RIGHTS); });
    return () => { alive = false; };
  }, [draft.kind, videoRights]);
  const rights = videoRights || NO_VIDEO_RIGHTS;
  // Vídeo do celular (galeria) ou link do YouTube
  const [videoSource, setVideoSource] = useState<'phone' | 'link'>('phone');
  const [localVideo, setLocalVideo] = useState<LocalVideo | null>(null);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const fromPhone = draft.kind === 'video' && !!rights.upload && videoSource === 'phone';
  useEffect(() => () => { if (localVideo) URL.revokeObjectURL(localVideo.url); }, [localVideo]);
  const pickVideo = async (file: File | undefined) => {
    setError(null);
    if (!file) return;
    const contentType = videoTypeOf(file);
    if (!contentType) { setError('Este arquivo não é um vídeo que a Fourux aceita (MP4, MOV ou WebM).'); return; }
    if (file.size > MAX_VIDEO_BYTES) { setError('O vídeo passa de 200 MB. Corte o vídeo ou envie para o YouTube e cole o link.'); return; }
    setLocalVideo(await readLocalVideo(file, contentType));
  };
  const videoCategories = (Object.keys(VIDEO_CATEGORIES) as VideoCategory[]).filter(c => c !== 'anuncio' || rights.announce);
  const videoCategory: VideoCategory = videoCategories.includes(draft.category) ? draft.category : 'culto';

  useEffect(() => { if (userId) writeDraft(userId, draft); }, [userId, draft]);

  useEffect(() => {
    draftImage = image ? { owner: userId, file: image } : null;
    setPhotoFilter('original');
    if (!image) { setPreview(null); return; }
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image, userId]);

  // "Foto" na entrada do feed: abre logo a escolha da imagem (uma vez)
  const askedPhoto = useRef(false);
  useEffect(() => {
    if (start !== 'photo' || askedPhoto.current) return;
    askedPhoto.current = true;
    fileInput.current?.click();
  }, [start]);

  // A caixa de texto cresce com o texto
  useEffect(() => {
    const el = textarea.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [draft.content, draft.kind]);

  const pickImage = (file?: File | null) => {
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) return setError('Escolha uma imagem JPEG, PNG, GIF ou WebP.');
    if (file.size > MAX_IMAGE) return setError('A imagem é muito grande: o máximo é 5 MB.');
    setError(null);
    setImage(file);
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) return setError('Este navegador não informa a localização.');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        set({ coords: { latitude: Number(pos.coords.latitude.toFixed(5)), longitude: Number(pos.coords.longitude.toFixed(5)) } });
        setLocating(false);
      },
      () => {
        setError('Não foi possível obter a localização. Autorize o acesso no navegador.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const { kind } = draft;
  const withPhoto = kind === 'post' || kind === 'donation';
  const colorOf = (key: BackgroundKey) => BACKGROUNDS.find(b => b.key === key)?.color || null;
  // O texto curto sem foto aparece já sobre a cor, como vai ficar no feed
  const postColor = kind === 'post' && !image && (!draft.content.trim() || fitsColor(draft.content)) ? colorOf(draft.background) : null;
  const tooLongForColor = kind === 'post' && !image && draft.background !== 'none' && !!draft.content.trim() && !fitsColor(draft.content);
  const prayerColor = kind === 'prayer' ? colorOf(draft.background) : null;
  const videoId = kind === 'video' && !fromPhone ? youtubeId(draft.url) : null;
  const filledOptions = draft.options.map(o => o.trim()).filter(Boolean);
  const canSubmit = {
    post: !!draft.content.trim() || !!image,
    donation: (!!draft.content.trim() || !!image) && draft.place.trim().length >= 3,
    video: (fromPhone ? !!localVideo : !!videoId) && draft.title.trim().length >= 3,
    prayer: !!draft.title.trim() && !!draft.content.trim(),
    devotional: draft.title.trim().length >= 3 && !!draft.verse.trim() && draft.content.trim().length >= 10,
    event: !!draft.event.title.trim() && !!draft.event.startDate,
    poll: draft.question.trim().length >= 5 && filledOptions.length >= 2,
  }[kind];

  const finish = (message: string) => {
    // Publicou: o rascunho e a foto guardados somem já (a janela fecha antes dos efeitos rodarem,
    // e sem isto a mesma publicação voltava pronta para publicar de novo)
    draftImage = null;
    writeDraft(userId, { ...EMPTY_DRAFT, kind });
    try { celebrate(submitRef.current); } catch { /* sem festa, segue */ }
    UIkit.notification({ message, status: 'success', pos: 'top-right' });
    setDraft({ ...EMPTY_DRAFT, kind });
    setImage(null);
    setLocalVideo(null);
    setTagged([]);
    onPublished?.();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || saving) return;
    setSaving(true);
    setError(null);
    try {
      if (kind === 'post' || kind === 'donation') {
        const data = kind === 'donation'
          ? { content: draft.content, type: 'donation', location: draft.place.trim(), ...(draft.coords || {}) }
          : { content: draft.content, ...(image ? {} : { background: draft.background }), ...(sector && { sector }), ...(tagIds && { tags: tagIds }) };
        // Com filtro: a foto sai já pintada (JPEG, até 2048 px); sem filtro, vai a original
        const photo = image && canFilter && !isOriginal(photoFilter)
          ? await filterPhoto(image, photoFilter, 2048, 0.9, image.name.replace(/\.[^.]+$/, '') + '.jpg')
          : image;
        const res = await api.createPost(data, photo || undefined);
        announceFeedChange('post', res.data);
        finish(kind === 'donation' ? 'Doação publicada para todas as comunidades' : sectorInfo ? `Publicado no feed como ${sectorInfo.label}` : 'Publicado no feed');
      } else if (kind === 'video') {
        const common = { title: draft.title.trim(), category: videoCategory, description: draft.content.trim(), pin: rights.pin && draft.pin, ...(tagged.length && { tags: tagged.map(p => p.id) }) };
        let upload: { key: string; thumbnailKey: string | null; portrait: boolean } | undefined;
        if (fromPhone && localVideo) {
          // O arquivo vai direto do celular para o armazenamento; depois a Fourux confere e publica
          const slot = (await api.requestVideoUpload({ contentType: localVideo.contentType, size: localVideo.file.size, thumbnail: !!localVideo.thumb })).data;
          setUploadPct(0);
          await putFile(slot.video.url, localVideo.file, localVideo.contentType, setUploadPct);
          let thumbnailKey: string | null = null;
          if (slot.thumbnail && localVideo.thumb) {
            try { await putFile(slot.thumbnail.url, localVideo.thumb, 'image/jpeg'); thumbnailKey = slot.thumbnail.key; } catch { /* sem capa */ }
          }
          upload = { key: slot.video.key, thumbnailKey, portrait: localVideo.portrait };
        }
        const res = await api.createVideo(upload ? { ...common, upload } : { ...common, url: draft.url.trim() });
        announceFeedChange('video', res.data);
        finish(res.data?.status !== 'approved' ? 'Vídeo enviado: aparece no feed depois da aprovação do líder'
          : rights.announce ? 'Vídeo publicado. A mocidade recebe aviso no celular.' : 'Vídeo publicado');
      } else if (kind === 'prayer') {
        const res = await api.createPrayerRequest({ title: draft.title.trim(), content: draft.content.trim(), background: draft.background, anonymous: !!draft.anonymous });
        announceFeedChange('prayer', res.data);
        finish('Pedido de oração publicado');
      } else if (kind === 'devotional') {
        await api.createDevotional({ title: draft.title.trim(), verse: draft.verse.trim(), content: draft.content.trim() });
        announceFeedChange('devotional');
        finish('Devocional publicado');
      } else if (kind === 'event') {
        const res = await api.createEvent(eventPayload(draft.event));
        announceFeedChange('event', res.data);
        finish('Encontro publicado');
      } else {
        const res = await api.createPoll({
          question: draft.question.trim(),
          options: filledOptions,
          expiresAt: draft.expiresAt ? new Date(`${draft.expiresAt}T23:59:59`).toISOString() : null,
        });
        announceFeedChange('poll', res.data);
        finish('Enquete publicada');
      }
    } catch (err: any) {
      // O rascunho fica como estava, para tentar de novo
      setError(err.message || 'Não foi possível publicar. Tente de novo.');
    } finally {
      setSaving(false);
      setUploadPct(null);
    }
  };

  const everyone = kind === 'donation' || kind === 'video';
  const visibility = kind === 'video' && rights.direct
    ? (rights.announce ? 'Todas as comunidades veem. A mocidade recebe aviso no celular.' : 'Todas as comunidades veem, na hora.')
    : kind === 'video'
    ? 'Depois da aprovação do líder, todas as comunidades veem'
    : everyone ? 'Todas as comunidades veem' : `Visível para ${community?.name || 'sua comunidade'}`;

  const textField = (label: string, placeholder: string, color: string | null = null) => (
    <>
      <label className="visually-hidden" htmlFor="composer-text">{label}</label>
      <textarea id="composer-text" ref={textarea} className={`composer-textarea${color ? ' is-colored' : ''}`} data-autofocus rows={4} maxLength={MAX_CONTENT}
        style={color ? { background: color } : undefined}
        placeholder={placeholder} value={draft.content} onChange={e => set({ content: e.target.value })} />
    </>
  );

  const canVideo = kinds.some(k => k.value === 'video');
  const shotPhoto = (file?: File | null) => {
    if (!file) return;
    if (kind !== 'post' && kind !== 'donation') set({ kind: 'post' });
    pickImage(file);
  };
  const shotVideo = async (file?: File) => {
    if (!file) return;
    set({ kind: 'video' });
    setVideoSource('phone');
    await pickVideo(file);
  };

  return (
    <form className="composer" onSubmit={submit} noValidate>
      <div className="composer-camera">
        <input ref={cameraPhoto} type="file" accept="image/*" capture="environment" hidden onChange={e => { shotPhoto(e.target.files?.[0]); e.target.value = ''; }} />
        <button type="button" className="composer-camera-btn" onClick={() => cameraPhoto.current?.click()}><Icon name="camera" size={20} /> Tirar foto</button>
        {canVideo && (
          <>
            <input ref={cameraVideo} type="file" accept="video/*" capture="environment" hidden onChange={e => { shotVideo(e.target.files?.[0]); e.target.value = ''; }} />
            <button type="button" className="composer-camera-btn" onClick={() => cameraVideo.current?.click()}><Icon name="videos" size={20} /> Gravar vídeo</button>
          </>
        )}
      </div>
      {!sector && (
        <div className="guardian-mode" role="radiogroup" aria-label="O que quer publicar">
          {kinds.map(k => (
            <label key={k.value} className={kind === k.value ? 'is-selected' : ''}>
              <input type="radio" name="composer-kind" value={k.value} checked={kind === k.value} onChange={() => set({ kind: k.value })} />
              {k.label}
            </label>
          ))}
        </div>
      )}

      <div className="composer-author">
        {sectorInfo ? (
          <span className="sector-avatar" style={{ background: sectorInfo.color, width: 40, height: 40 }} aria-hidden="true"><Icon name={sectorInfo.icon} size={20} /></span>
        ) : <Avatar name={user?.name || ''} profileImage={user?.profileImage} size={40} />}
        <span>
          {sectorInfo ? sectorInfo.label : user?.name}
          <span className="composer-author-note" style={{ display: 'block' }}>{sectorInfo ? `Postado por ${user?.name} · ${visibility}` : visibility}</span>
        </span>
      </div>

      {kind === 'post' && (
        <>
          {textField('Texto da publicação', 'O que você quer compartilhar?', postColor)}
          {verses.length > 0 && (
            <div className="composer-verses">
              <p className="composer-verses-title">Versículos de hoje</p>
              <Chips
                label="Versículos de hoje: toque para colar na publicação"
                items={verses.map(v => ({
                  key: v[0],
                  title: v[1],
                  text: quoteVerse(v),
                  label: <><strong>{v[0]}</strong><span className="chip-preview">{v[1]}</span></>,
                }))}
                onPick={verse => {
                  set({ content: draft.content.trim() ? `${draft.content.trim()}\n\n${verse}` : verse });
                  textarea.current?.focus();
                }}
              />
            </div>
          )}
          {!image && <Swatches value={draft.background} onChange={background => set({ background })} />}
          {tooLongForColor && <p className="form-hint" style={{ margin: 0 }}>Textos com mais de {MAX_COLORED} caracteres aparecem sem cor.</p>}
        </>
      )}

      {kind === 'donation' && textField('O que está doando', 'O que você está doando? Ex.: sofá de 3 lugares em bom estado.')}

      {kind === 'prayer' && (
        <>
          <div>
            <label className={prayerColor ? 'visually-hidden' : 'form-label'} htmlFor="composer-title">Pedido de oração</label>
            {prayerColor ? (
              <textarea id="composer-title" className="composer-title-colored" maxLength={120} rows={3} aria-required="true"
                placeholder="Pelo que você quer oração?" data-autofocus style={{ background: prayerColor }}
                value={draft.title} onChange={e => set({ title: e.target.value.replace(/\n/g, ' ') })} />
            ) : (
              <input id="composer-title" className="form-input" maxLength={120} placeholder="Ex.: Entrevista de emprego" aria-required="true"
                data-autofocus value={draft.title} onChange={e => set({ title: e.target.value })} />
            )}
          </div>
          <Swatches value={draft.background} onChange={background => set({ background })} />
          <div>
            <label className="form-label" htmlFor="composer-text">Conte um pouco mais</label>
            <textarea id="composer-text" className="form-input" rows={4} maxLength={2000} aria-required="true"
              placeholder="A comunidade vai orar por você" value={draft.content} onChange={e => set({ content: e.target.value })} />
          </div>
          <label className="anon-toggle">
            <input type="checkbox" checked={!!draft.anonymous} onChange={e => set({ anonymous: e.target.checked })} />
            <span>
              <strong>Pedir sem mostrar meu nome</strong>
              <span className="form-hint">{draft.anonymous ? 'A comunidade ora sem saber quem pediu. Só a liderança vê o seu nome.' : 'Seu nome aparece no pedido.'}</span>
            </span>
          </label>
        </>
      )}

      {kind === 'video' && rights.upload && (
        <div className="video-source" role="tablist" aria-label="De onde vem o vídeo">
          <button type="button" role="tab" aria-selected={videoSource === 'phone'} className={videoSource === 'phone' ? 'is-active' : ''}
            onClick={() => { setVideoSource('phone'); setError(null); }}><Icon name="camera" size={16} /> Do celular</button>
          <button type="button" role="tab" aria-selected={videoSource === 'link'} className={videoSource === 'link' ? 'is-active' : ''}
            onClick={() => { setVideoSource('link'); setError(null); }}><Icon name="link" size={16} /> Link do YouTube</button>
        </div>
      )}

      {kind === 'video' && fromPhone && (
        localVideo ? (
          <div>
            <div className={`video-local${localVideo.portrait ? ' is-portrait' : ''}`}>
              <video src={localVideo.url} controls playsInline preload="metadata" aria-label="Vídeo escolhido" />
            </div>
            <div className="video-local-bar">
              <span>{(localVideo.file.size / 1024 / 1024).toFixed(1)} MB{localVideo.duration ? ` · ${formatDuration(localVideo.duration)}` : ''}</span>
              {uploadPct === null && <button type="button" className="link-btn" onClick={() => setLocalVideo(null)}>Trocar vídeo</button>}
            </div>
            {uploadPct !== null && (
              <div role="progressbar" aria-label="Envio do vídeo" aria-valuenow={uploadPct} aria-valuemin={0} aria-valuemax={100}>
                <div className="video-progress"><span style={{ width: `${uploadPct}%` }} /></div>
                <p className="form-hint">{uploadPct < 100 ? `Enviando o vídeo… ${uploadPct}%. Não feche esta tela.` : 'Vídeo enviado. Publicando…'}</p>
              </div>
            )}
          </div>
        ) : (
          <label className="video-pick">
            <input type="file" accept="video/*" onChange={e => { pickVideo(e.target.files?.[0]); e.target.value = ''; }} />
            <Icon name="upload" size={20} /> Escolher vídeo da galeria
            <span className="visually-hidden">Até 200 MB</span>
          </label>
        )
      )}

      {kind === 'video' && (
        <>
          {!fromPhone && <div>
            <label className="form-label" htmlFor="composer-url">Link do YouTube</label>
            <input id="composer-url" className="form-input" type="url" inputMode="url" placeholder="https://www.youtube.com/watch?v=…" aria-required="true"
              data-autofocus value={draft.url} onChange={e => set({ url: e.target.value })} />
            <p className="form-hint">
              {draft.url && !videoId ? 'Este link não é de um vídeo do YouTube.'
                : rights.direct ? 'Cole o link de um vídeo ou Shorts do YouTube. Ele toca dentro da Fourux.'
                : 'Filmou um culto ou um louvor? Envie para o YouTube e cole aqui o link.'}
            </p>
          </div>}
          {videoId && <span className="video-thumb"><img src={youtubeThumbnail(videoId)} alt="Capa do vídeo" /></span>}
          <div className="form-grid">
            <div>
              <label className="form-label" htmlFor="composer-title">Título</label>
              <input id="composer-title" className="form-input" maxLength={120} placeholder={rights.direct ? 'Ex.: Aviso do retiro' : 'Ex.: Culto de domingo'} aria-required="true"
                value={draft.title} onChange={e => set({ title: e.target.value })} />
            </div>
            <div>
              <label className="form-label" htmlFor="composer-category">Categoria</label>
              <select id="composer-category" className="uk-select" value={videoCategory} onChange={e => set({ category: e.target.value as VideoCategory })}>
                {videoCategories.map(c => <option key={c} value={c}>{VIDEO_CATEGORIES[c]}</option>)}
              </select>
            </div>
          </div>
          {rights.pin && (
            <label className="anon-toggle">
              <input type="checkbox" checked={!!draft.pin} onChange={e => set({ pin: e.target.checked })} />
              <span>
                <strong>Fixar no topo do feed</strong>
                <span className="form-hint">{draft.pin ? 'Fica no topo da sua comunidade até a liderança tirar.' : 'Para anúncio importante.'}</span>
              </span>
            </label>
          )}
          <div>
            <label className="form-label" htmlFor="composer-text">Descrição<Optional /></label>
            <textarea id="composer-text" className="form-input" rows={2} maxLength={1000} value={draft.content} onChange={e => set({ content: e.target.value })} />
          </div>
        </>
      )}

      {kind === 'devotional' && (
        <>
          <div className="form-grid">
            <div>
              <label className="form-label" htmlFor="composer-title">Título</label>
              <input id="composer-title" className="form-input" maxLength={120} placeholder="Ex.: Fé em ação" aria-required="true"
                data-autofocus value={draft.title} onChange={e => set({ title: e.target.value })} />
            </div>
            <div>
              <label className="form-label" htmlFor="composer-verse">Versículo</label>
              <input id="composer-verse" className="form-input" maxLength={200} placeholder="Ex.: João 3:16" aria-required="true"
                value={draft.verse} onChange={e => set({ verse: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="form-label" htmlFor="composer-text">Reflexão</label>
            <textarea id="composer-text" className="form-input" rows={6} maxLength={MAX_CONTENT} aria-required="true"
              placeholder="Escreva a reflexão de hoje…" value={draft.content} onChange={e => set({ content: e.target.value })} />
            <p className="form-hint">Fica no topo do feed durante 24 horas.</p>
          </div>
        </>
      )}

      {kind === 'event' && (
        <EventFields value={draft.event} onChange={patch => set({ event: { ...draft.event, ...patch } })} autoFocus />
      )}

      {kind === 'poll' && (
        <div className="form-stack">
          <div>
            <label className="form-label" htmlFor="poll-question">Pergunta</label>
            <input id="poll-question" className="form-input" data-autofocus aria-required="true" maxLength={200} placeholder="Ex.: Qual o melhor dia para o ensaio?"
              value={draft.question} onChange={e => set({ question: e.target.value })} />
          </div>
          <fieldset style={{ margin: 0, padding: 0, border: 0 }}>
            <legend className="form-label">Opções</legend>
            <div className="composer-poll-options">
              {draft.options.map((option, i) => (
                <div key={i} className="composer-poll-option">
                  <input className="form-input" maxLength={100} placeholder={`Opção ${i + 1}`} aria-label={`Opção ${i + 1}`}
                    value={option} onChange={e => set({ options: draft.options.map((o, idx) => (idx === i ? e.target.value : o)) })} />
                  {draft.options.length > 2 && (
                    <button type="button" className="action-btn" aria-label={`Remover opção ${i + 1}`}
                      onClick={() => set({ options: draft.options.filter((_, idx) => idx !== i) })}>
                      <Icon name="close" size={18} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {draft.options.length < 6 && (
              <button type="button" className="ghost-btn" style={{ marginTop: '6px', paddingLeft: 0 }} onClick={() => set({ options: [...draft.options, ''] })}>
                <Icon name="plus" size={18} /> Adicionar opção
              </button>
            )}
          </fieldset>
          <div>
            <label className="form-label" htmlFor="poll-expires">Encerra em<Optional /></label>
            <input id="poll-expires" className="form-input" type="date" style={{ maxWidth: '220px' }} min={new Date().toISOString().slice(0, 10)}
              value={draft.expiresAt} onChange={e => set({ expiresAt: e.target.value })} />
          </div>
        </div>
      )}

      {withPhoto && preview && (
        <div className="composer-preview">
          <img src={filtered || preview} alt="Imagem escolhida" />
          <button type="button" className="action-btn" aria-label="Remover imagem" onClick={() => setImage(null)}>
            <Icon name="close" size={18} />
          </button>
        </div>
      )}
      {withPhoto && preview && canFilter && image && <PhotoFilters file={image} value={photoFilter} onChange={setPhotoFilter} />}

      {kind === 'donation' && (
        <div>
          <label className="form-label" htmlFor="donation-place">Onde buscar</label>
          <input id="donation-place" className="form-input" type="text" aria-required="true" maxLength={200}
            placeholder="Bairro, cidade ou ponto de referência" value={draft.place} onChange={e => set({ place: e.target.value })} />
          <div className="protection-row" style={{ marginTop: '8px' }}>
            {draft.coords ? (
              <>
                <span className="composer-visibility"><Icon name="location" size={16} /> Localização GPS salva</span>
                <a href={`https://www.google.com/maps/search/?api=1&query=${draft.coords.latitude},${draft.coords.longitude}`} target="_blank" rel="noreferrer" style={{ fontSize: '14px', fontWeight: 600 }}>Ver no mapa</a>
                <button type="button" className="link-btn" onClick={() => set({ coords: null })}>Remover</button>
              </>
            ) : (
              <button type="button" className="uk-button uk-button-default uk-button-small" onClick={useMyLocation} disabled={locating}>
                <Icon name="location" size={16} /> {locating ? 'Obtendo a localização…' : 'Usar minha localização'}
              </button>
            )}
          </div>
          <p className="form-hint">A doação e o local ficam visíveis para todas as comunidades. Compartilhe só o que se sentir confortável.</p>
        </div>
      )}

      {(kind === 'post' || kind === 'video') && <TagField value={tagged} onChange={setTagged} />}

      {error && (
        <div className="error-note" role="alert">
          <Icon name="warning" size={18} />
          <span>{error}</span>
        </div>
      )}

      <div className="composer-toolbar">
        {withPhoto ? (
          <>
            <input ref={fileInput} type="file" accept={IMAGE_TYPES.join(',')} hidden onChange={e => { pickImage(e.target.files?.[0]); e.target.value = ''; }} />
            <button type="button" className="ghost-btn" onClick={() => fileInput.current?.click()}>
              <Icon name="image" size={20} /> {image ? 'Trocar foto' : 'Foto'}
            </button>
          </>
        ) : <span />}
        <button ref={submitRef} type="submit" className="uk-button uk-button-primary" disabled={!canSubmit || saving}>
          {saving ? <><span uk-spinner="ratio: 0.5"></span> Publicando…</> : 'Publicar'}
        </button>
      </div>
    </form>
  );
};

type OpenComposer = (start?: ComposerStart, initialContent?: string) => void;
const ComposerContext = createContext<{ openComposer: OpenComposer }>({ openComposer: () => {} });

export const useComposer = () => useContext(ComposerContext);

/** Disponibiliza "Publicar" em toda a app: abre o formulário num diálogo, por cima da página atual. */
export const ComposerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [open, setOpen] = useState<{ start?: ComposerStart; initialContent?: string } | null>(null);
  return (
    <ComposerContext.Provider value={{ openComposer: (start, initialContent) => setOpen({ start, initialContent }) }}>
      {children}
      {open && (
        <Modal title="Publicar" onClose={() => setOpen(null)} width={600}>
          <Composer start={open.start} initialContent={open.initialContent} onPublished={() => setOpen(null)} />
        </Modal>
      )}
    </ComposerContext.Provider>
  );
};
