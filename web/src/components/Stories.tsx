import React, { useCallback, useEffect, useRef, useState } from 'react';
import PhotoFilters, { useFilteredPreview } from './PhotoFilters';
import { filterPhoto } from '../lib/photoFilters';
import { createPortal } from 'react-dom';
import UIkit from 'uikit';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Avatar from './Avatar';
import Icon from './Icon';
import { RadioBubble } from './Radio';
import Modal from './Modal';
import { announcePoints } from './Scoreboard';
import { MentionInput, MentionText, TagField, TagItem, TagLine, TagPerson, useMentions } from './Tags';
import { tr, trx } from '../lib/i18n';

/* ─── Tipos (o que o servidor devolve) ──────────────────────── */
interface Person { id: string; name: string; profileImage?: string | null }
export interface StoryMusic {
  id?: string; title: string; artist: string; url: string; source: 'biblioteca' | 'openverse';
  license?: string | null; licenseUrl?: string | null; sourceUrl?: string | null; mood?: string;
}
export interface StoryItem {
  id: string; imageUrl: string | null; text: string | null; bg: string | null;
  createdAt: string; expiresAt: string; seen: boolean; views?: number; music?: StoryMusic | null;
  myReactions?: string[]; comments?: number; reactions?: number; sharedFrom?: { id: string; name: string } | null;
  tags?: TagItem[];
}
interface StoryComment { id: string; text: string; createdAt: string; user: Person; canDelete: boolean }
// Curtir é o ❤️; as outras reações ficam na fileira de emojis. Só quem postou vê quem reagiu.
const REACTIONS: { type: string; emoji: string; label: string }[] = [
  { type: 'fire', emoji: '🔥', label: tr('Fogo') },
  { type: 'pray', emoji: '🙏', label: tr('Amém') },
  { type: 'clap', emoji: '👏', label: tr('Palmas') },
  { type: 'laugh', emoji: '😂', label: tr('Risada') },
];
const EMOJI: Record<string, string> = { heart: '❤️', fire: '🔥', pray: '🙏', clap: '👏', laugh: '😂' };
export interface StoryGroup { author: Person; items: StoryItem[]; mine: boolean; allSeen: boolean }

const DURATION = 5000;
// Com música, o story fica mais tempo na tela (como no Instagram)
const MUSIC_DURATION = 15000;

/* ─── Som: um único player para os stories ─────────────────── */
// O iPhone só deixa tocar som depois de um toque: o toque que abre o story "destrava" este player
const SILENT = 'data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
let shared: HTMLAudioElement | null = null;
const player = () => {
  if (!shared && typeof Audio !== 'undefined') { shared = new Audio(); shared.preload = 'auto'; }
  return shared;
};
export const unlockStoryAudio = () => {
  const a = player();
  if (!a || a.dataset.unlocked) return;
  a.src = SILENT;
  a.play().then(() => { a.dataset.unlocked = '1'; }).catch(() => {});
};
const MOODS: Record<string, string> = { adoracao: tr('Adoração'), gospel: tr('Gospel'), piano: tr('Piano'), violao: tr('Violão'), paz: tr('Paz') };
const musicCredit = (m: StoryMusic) => (m.source === 'openverse'
  ? `${m.license === 'cc0' ? 'CC0' : 'CC BY'} · Jamendo`
  : 'Pixabay');
const MAX_TEXT = 200;
export const STORY_BG: Record<string, string> = {
  roxo: 'linear-gradient(160deg, #7c3aed, #db2777)',
  azul: 'linear-gradient(160deg, #2563eb, #06b6d4)',
  verde: 'linear-gradient(160deg, #15803d, #65a30d)',
  laranja: 'linear-gradient(160deg, #ea580c, #f59e0b)',
  preto: 'linear-gradient(160deg, #111827, #374151)',
};
const BG_NAMES: Record<string, string> = { roxo: tr('roxo'), azul: tr('azul'), verde: tr('verde'), laranja: tr('laranja'), preto: tr('preto') };
const firstName = (name?: string) => (name || '').trim().split(/\s+/)[0] || '';
const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });
export const storyAgo = (iso: string, now = Date.now()) => {
  const min = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (min < 1) return tr('agora');
  if (min < 60) return tr('{0} min', min);
  return tr('{0} h', Math.floor(min / 60));
};
const firstUnseen = (g: StoryGroup) => Math.max(0, g.items.findIndex(i => !i.seen));


/* ─── Escolher música: biblioteca do culto ou busca (Openverse) ─ */
export const MusicPicker: React.FC<{ onPick: (m: StoryMusic) => void; onBack: () => void }> = ({ onPick, onBack }) => {
  const [tab, setTab] = useState<'culto' | 'buscar'>('culto');
  const [library, setLibrary] = useState<StoryMusic[] | null>(null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<StoryMusic[] | null>(null);
  const [error, setError] = useState('');
  const [tips, setTips] = useState<string[] | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => { api.getStoryMusic().then(res => setLibrary(res.data || [])).catch(() => setLibrary([])); }, []);
  useEffect(() => () => { audio.current?.pause(); }, []);
  // Palavras que têm músicas livres (o site confere a cada hora)
  useEffect(() => {
    if (tab !== 'buscar' || tips !== null) return;
    api.getStoryMusicSuggestions().then(res => setTips(res.data || [])).catch(() => setTips([]));
  }, [tab, tips]);
  useEffect(() => {
    if (tab !== 'buscar' || q.trim().length < 2) { setFound(null); setError(''); return; }
    const t = setTimeout(() => {
      setFound(null); setError('');
      api.searchStoryMusic(q.trim()).then(res => setFound(res.data || [])).catch((err: any) => { setFound([]); setError(err.message || tr('Não deu para buscar agora')); });
    }, 450);
    return () => clearTimeout(t);
  }, [q, tab]);

  const keyOf = (m: StoryMusic) => `${m.source}:${m.id}`;
  const preview = (m: StoryMusic) => {
    if (!audio.current) audio.current = new Audio();
    const a = audio.current;
    if (playing === keyOf(m)) { a.pause(); setPlaying(null); return; }
    a.src = m.url;
    a.currentTime = 0;
    a.play().then(() => setPlaying(keyOf(m))).catch(() => notify(tr('Não deu para tocar esta música')));
    a.onended = () => setPlaying(null);
  };
  const row = (m: StoryMusic) => (
    <li key={keyOf(m)} className="music-row">
      <button type="button" className="music-play" aria-label={playing === keyOf(m) ? tr('Pausar {0}', m.title) : tr('Ouvir {0}', m.title)} onClick={() => preview(m)}>
        <Icon name={playing === keyOf(m) ? 'pause' : 'play'} size={18} />
      </button>
      <span className="music-info"><strong>{m.title}</strong><span>{m.artist} · {musicCredit(m)}</span></span>
      <button type="button" className="uk-button uk-button-default uk-button-small" onClick={() => { audio.current?.pause(); onPick(m); }}>{tr('Usar')}</button>
    </li>
  );
  const groups = (library || []).reduce<Record<string, StoryMusic[]>>((acc, m) => { (acc[m.mood || 'outras'] ||= []).push(m); return acc; }, {});

  return (
    <div className="music-picker">
      <div className="music-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'culto'} className={tab === 'culto' ? 'is-on' : ''} onClick={() => setTab('culto')}>{tr('Do culto')}</button>
        <button type="button" role="tab" aria-selected={tab === 'buscar'} className={tab === 'buscar' ? 'is-on' : ''} onClick={() => setTab('buscar')}>{tr('Buscar')}</button>
      </div>
      {tab === 'culto' && (library === null ? <span uk-spinner="ratio: 0.7"></span> : (
        <div className="music-list">
          {Object.entries(groups).map(([mood, list]) => (
            <section key={mood}><h3 className="music-mood">{MOODS[mood] || tr('Outras')}</h3><ul>{list.map(row)}</ul></section>
          ))}
        </div>
      ))}
      {tab === 'buscar' && (
        <>
          <label className="visually-hidden" htmlFor="music-search">{tr('Buscar música')}</label>
          <div className="tree-search"><Icon name="search" size={16} /><input id="music-search" className="uk-input" placeholder={tr('piano, worship, acoustic…')} value={q} onChange={e => setQ(e.target.value)} autoComplete="off" /></div>
          <p className="muted" style={{ fontSize: '12.5px', margin: '6px 0' }}>{tr('Músicas livres do Jamendo (licença CC0 ou CC BY). Busque em inglês para achar mais.')}</p>
          {error && <p className="music-error" role="alert">{error}</p>}
          {q.trim().length >= 2 && found === null && !error && <span uk-spinner="ratio: 0.7"></span>}
          {found && found.length === 0 && !error && <p className="muted" style={{ fontSize: '14px', marginBottom: '4px' }}>{tr('Nada livre para usar com essa palavra.')}</p>}
          {(q.trim().length < 2 || (found && found.length === 0)) && !!tips?.length && (
            <div className="music-tips">
              <span className="muted">{tr('Palavras que têm músicas livres:')}</span>
              <div>{tips.map(t => <button key={t} type="button" className="music-tip" onClick={() => setQ(t)}>{t}</button>)}</div>
            </div>
          )}
          {found && found.length > 0 && <ul className="music-list">{found.map(row)}</ul>}
        </>
      )}
      <div className="story-actions"><button type="button" className="uk-button uk-button-default" onClick={() => { audio.current?.pause(); onBack(); }}>{tr('Voltar')}</button></div>
    </div>
  );
};

/* ─── Novo story: foto com legenda ou só texto ─────────────── */
export const StoryComposer: React.FC<{ onClose: () => void; onDone: () => void }> = ({ onClose, onDone }) => {
  const [mode, setMode] = useState<'escolher' | 'foto' | 'texto'>('escolher');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [photoFilter, setPhotoFilter] = useState('original');
  const filtered = useFilteredPreview(file, photoFilter);
  const [text, setText] = useState('');
  const [bg, setBg] = useState('roxo');
  const [music, setMusic] = useState<StoryMusic | null>(null);
  const [tagged, setTagged] = useState<TagPerson[]>([]);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const pick = (f?: File | null) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return notify(tr('Escolha uma foto'));
    setFile(f);
    setPhotoFilter('original');
    setPreview(URL.createObjectURL(f));
    setMode('foto');
  };
  const publish = async () => {
    if (saving) return;
    if (mode === 'texto' && !text.trim()) return notify(tr('Escreva alguma coisa'));
    setSaving(true);
    try {
      let image: File | undefined;
      if (mode === 'foto' && file) {
        try {
          // A foto fica leve (máx. 1600 px, JPEG) e já sai com o filtro escolhido
          image = await filterPhoto(file, photoFilter, 1600, 0.85, 'story.jpg');
        } catch {
          notify(tr('Não deu para abrir esta foto. Tente outra.'));
          return;
        }
      }
      const res = await api.createStory({ text: text.trim(), bg, ...(music?.id && { musicSource: music.source, musicId: music.id }), ...(tagged.length && { tags: tagged.map(p => p.id) }) }, image);
      const got = res?.data?.points || 0;
      notify(got ? tr('Story publicado · +{0} pontos', got) : tr('Story publicado'), 'success');
      if (got) announcePoints();
      onDone();
      onClose();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível publicar'));
    } finally {
      setSaving(false);
    }
  };

  if (picking) {
    return (
      <Modal title={tr('Música do story')} onClose={onClose} width={420}>
        <MusicPicker onPick={m => { setMusic(m); setPicking(false); }} onBack={() => setPicking(false)} />
      </Modal>
    );
  }
  const musicChip = (
    <div className="story-music-pick">
      {music ? (
        <span className="story-music-chip"><Icon name="music" size={16} /><span>{music.title} · {music.artist}</span>
          <button type="button" aria-label={tr('Tirar a música')} onClick={() => setMusic(null)}><Icon name="close" size={16} /></button></span>
      ) : (
        <button type="button" className="uk-button uk-button-default" onClick={() => setPicking(true)}><Icon name="music" size={16} /> {tr('Música')}</button>
      )}
    </div>
  );

  return (
    <Modal title={tr('Novo story')} onClose={onClose} width={420}>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => pick(e.target.files?.[0])} />
      {/* Câmera direto (sem passar pelo menu da galeria) */}
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      {mode === 'escolher' && (
        <div className="story-modes is-three">
          <button type="button" className="story-mode" onClick={() => cameraRef.current?.click()}>
            <Icon name="camera" size={26} /><span>{tr('Câmera')}</span>
          </button>
          <button type="button" className="story-mode" onClick={() => fileRef.current?.click()}>
            <Icon name="image" size={26} /><span>{tr('Galeria')}</span>
          </button>
          <button type="button" className="story-mode is-text" onClick={() => setMode('texto')}>
            <span className="story-mode-aa">{tr('Aa')}</span><span>{tr('Texto')}</span>
          </button>
        </div>
      )}
      {mode === 'foto' && (
        <>
          <div className="story-frame">
            <img src={filtered || preview} alt={tr('Foto do story')} />
            {text.trim() && <p className="story-caption">{text}</p>}
          </div>
          {file && <PhotoFilters file={file} value={photoFilter} onChange={setPhotoFilter} />}
          <label className="visually-hidden" htmlFor="story-caption">{tr('Legenda')}</label>
          <input id="story-caption" className="uk-input story-input" maxLength={MAX_TEXT} placeholder={tr('Escreva uma legenda (opcional)')} value={text} onChange={e => setText(e.target.value)} />
        </>
      )}
      {mode === 'texto' && (
        <>
          <div className="story-frame is-text" style={{ background: STORY_BG[bg] }}>
            <label className="visually-hidden" htmlFor="story-text">{tr('Texto do story')}</label>
            <textarea id="story-text" className="story-textarea" maxLength={MAX_TEXT} placeholder={tr('Escreva aqui…')} value={text} onChange={e => setText(e.target.value)} data-autofocus />
          </div>
          <div className="story-colors" role="radiogroup" aria-label={tr('Cor do fundo')}>
            {Object.keys(STORY_BG).map(k => (
              <button key={k} type="button" role="radio" aria-checked={bg === k} aria-label={BG_NAMES[k]} className={`story-color${bg === k ? ' is-on' : ''}`} style={{ background: STORY_BG[k] }} onClick={() => setBg(k)} />
            ))}
          </div>
        </>
      )}
      {mode !== 'escolher' && musicChip}
      {mode !== 'escolher' && <TagField value={tagged} onChange={setTagged} />}
      {mode !== 'escolher' && (
        <div className="story-actions">
          <button type="button" className="uk-button uk-button-primary" disabled={saving} onClick={publish}>{saving ? tr('Publicando…') : tr('Publicar')}</button>
          <button type="button" className="uk-button uk-button-default" onClick={() => (mode === 'foto' ? fileRef.current?.click() : setMode('escolher'))}>
            {mode === 'foto' ? tr('Trocar foto') : tr('Voltar')}
          </button>
        </div>
      )}
      <p className="muted" style={{ fontSize: '13px', marginBottom: 0 }}>{tr('Some sozinho em 24 horas. Você vê quem viu.')}</p>
    </Modal>
  );
};

/* ─── Tela cheia: assistir aos stories ─────────────────────── */
export const StoryViewer: React.FC<{ groups: StoryGroup[]; start: number; onClose: () => void }> = ({ groups, start, onClose }) => {
  const { user } = useAuth();
  const [gi, setGi] = useState(start);
  const [ii, setIi] = useState(() => firstUnseen(groups[start]));
  const [progress, setProgress] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [sheet, setSheet] = useState<'none' | 'views' | 'delete' | 'comments' | 'react' | 'repost'>('none');
  const [viewers, setViewers] = useState<(Person & { viewedAt: string; reactions?: string[] })[] | null>(null);
  const [comments, setComments] = useState<StoryComment[] | null>(null);
  const [draft, setDraft] = useState('');
  const mentions = useMentions();
  const [sending, setSending] = useState(false);
  const [pop, setPop] = useState<string | null>(null);
  const [, force] = useState(0);
  const [muted, setMuted] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const group = groups[gi];
  const item = group?.items[ii];
  const leader = user?.role === 'leader' || user?.role === 'admin';
  const paused = sheet !== 'none' || !loaded;
  const duration = item?.music ? MUSIC_DURATION : DURATION;

  const next = useCallback(() => {
    if (ii < group.items.length - 1) { setIi(ii + 1); return; }
    if (gi < groups.length - 1) { setGi(gi + 1); setIi(firstUnseen(groups[gi + 1])); return; }
    onClose();
  }, [gi, ii, group, groups, onClose]);
  const prev = useCallback(() => {
    if (ii > 0) { setIi(ii - 1); return; }
    if (gi > 0) { setGi(gi - 1); setIi(groups[gi - 1].items.length - 1); }
  }, [gi, ii, groups]);

  // Cada story novo: recomeça a barra, espera a foto carregar e marca como visto
  useEffect(() => {
    if (!item) return;
    setProgress(0);
    setSheet('none');
    setLoaded(!item.imageUrl);
    if (!group.mine && !item.seen) {
      item.seen = true;
      group.allSeen = group.items.every(i => i.seen);
      api.viewStory(item.id).catch(() => {});
    }
  }, [item?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setProgress(p => p + 100 / duration), 100);
    return () => clearInterval(t);
  }, [paused, item?.id, duration]);

  // Música do story: toca junto, em volta; para ao pausar, trocar de story ou fechar
  useEffect(() => {
    const a = player();
    if (!a) return;
    if (!item?.music) { a.pause(); setBlocked(false); return; }
    if (a.getAttribute('data-src') !== item.music.url) {
      a.src = item.music.url;
      a.setAttribute('data-src', item.music.url);
      a.loop = true;
    }
    a.currentTime = 0;
  }, [item?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const a = player();
    if (!a || !item?.music) return;
    a.muted = muted;
    if (paused) { a.pause(); return; }
    a.play().then(() => setBlocked(false)).catch(() => setBlocked(true));
  }, [paused, muted, item?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { const a = player(); a?.pause(); a?.removeAttribute('data-src'); }, []);
  useEffect(() => { if (progress >= 1) next(); }, [progress, next]);

  // A página por trás não rola e o foco vai para o "Fechar"
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const tick = setInterval(() => force(n => n + 1), 60000);
    return () => { document.body.style.overflow = before; clearInterval(tick); };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Escrevendo um comentário: as setas andam no texto, não trocam de story
      const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea');
      if (typing && e.key !== 'Escape') return;
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') prev();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [next, prev, onClose]);

  const openViews = async () => {
    setSheet('views');
    setViewers(null);
    try { setViewers((await api.getStoryViews(item.id)).data || []); } catch (err: any) { notify(err.message || tr('Não foi possível carregar')); setSheet('none'); }
  };
  // Curtir (❤️) e reagir: liga e desliga; o emoji sobe na tela
  const toggleReaction = async (type: string) => {
    const mine = item.myReactions || [];
    const on = mine.includes(type);
    item.myReactions = on ? mine.filter(t => t !== type) : [...mine, type];
    if (!on) { setPop(EMOJI[type]); setTimeout(() => setPop(null), 900); }
    if (sheet === 'react') setSheet('none');
    force(n => n + 1);
    try {
      if (on) await api.unreactStory(item.id, type);
      else { await api.reactStory(item.id, type); announcePoints(); }
    } catch (err: any) {
      item.myReactions = mine;
      force(n => n + 1);
      notify(err.message || tr('Não foi possível reagir'));
    }
  };
  const openComments = async () => {
    setSheet('comments');
    setComments(null);
    try { setComments((await api.getStoryComments(item.id)).data || []); } catch (err: any) { notify(err.message || tr('Não foi possível carregar')); setSheet('none'); }
  };
  const sendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const res = await api.commentStory(item.id, mentions.encode(text));
      setComments(list => [...(list || []), res.data]);
      item.comments = (item.comments || 0) + 1;
      setDraft('');
      mentions.reset();
      if (!group.mine) announcePoints();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível comentar'));
    } finally {
      setSending(false);
    }
  };
  const deleteComment = async (c: StoryComment) => {
    try {
      await api.deleteStoryComment(c.id);
      setComments(list => (list || []).filter(x => x.id !== c.id));
      item.comments = Math.max(0, (item.comments || 1) - 1);
    } catch (err: any) {
      notify(err.message || tr('Não foi possível apagar'));
    }
  };
  const repost = async () => {
    try {
      const res = await api.repostStory(item.id);
      notify(res.data?.points ? tr('Repostado no seu story · +{0} pontos', res.data.points) : tr('Repostado no seu story'), 'success');
      if (res.data?.points) announcePoints();
      window.dispatchEvent(new Event('fourux:stories'));
      setSheet('none');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível repostar'));
    }
  };
  const remove = async () => {
    try {
      await api.deleteStory(item.id);
      notify(tr('Story apagado'), 'success');
      group.items.splice(ii, 1);
      // Acabaram os stories desta pessoa: fecha (não pula para os de outra pessoa)
      if (!group.items.length) { onClose(); return; }
      setIi(Math.min(ii, group.items.length - 1));
      setSheet('none');
      force(n => n + 1);
    } catch (err: any) {
      notify(err.message || tr('Não foi possível apagar'));
    }
  };
  const tap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (sheet !== 'none') { setSheet('none'); return; }
    const box = e.currentTarget.getBoundingClientRect();
    if (e.clientX - box.left < box.width / 3) prev(); else next();
  };

  if (!group || !item) return null;
  return createPortal(
    <div className="story-viewer" role="dialog" aria-modal="true" aria-label={tr('Stories de {0}', group.author.name)}>
      <div className="story-stage">
        <div className="story-bars" aria-hidden="true">
          {group.items.map((s, k) => (
            <span key={s.id}><i style={{ width: `${k < ii ? 100 : k === ii ? Math.min(100, progress * 100) : 0}%` }} /></span>
          ))}
        </div>
        <div className="story-top">
          <Avatar name={group.author.name} profileImage={group.author.profileImage} size={34} />
          <span className="story-who">
            <strong>{group.mine ? tr('Seu story') : group.author.name}</strong>
            <span>{storyAgo(item.createdAt)}{item.sharedFrom ? tr(' · repostado de {0}', item.sharedFrom.name) : ''}</span>
          </span>
          {item.music && (
            <button type="button" className="story-icon-btn" aria-label={muted ? tr('Ligar o som') : tr('Tirar o som')} onClick={() => setMuted(m => !m)}>
              <Icon name={muted ? 'mute' : 'volume'} size={22} />
            </button>
          )}
          <button ref={closeRef} type="button" className="story-icon-btn" aria-label={tr('Fechar')} onClick={onClose}><Icon name="close" size={24} /></button>
        </div>
        <div className="story-body" onClick={tap} style={item.imageUrl ? undefined : { background: STORY_BG[item.bg || 'roxo'] }}>
          {item.imageUrl ? (
            <>
              <img src={item.imageUrl} alt={item.text || tr('Story de {0}', group.author.name)} onLoad={() => setLoaded(true)} onError={() => setLoaded(true)} />
              {item.text && <p className="story-caption">{item.text}</p>}
            </>
          ) : <p className="story-bigtext">{item.text}</p>}
          {!!item.tags?.length && <TagLine tags={item.tags} className="story-tags" onOpen={onClose} />}
        </div>
        {item.music && (
          <div className="story-music">
            <Icon name="music" size={15} />
            <span className="story-music-name">{item.music.title} · {item.music.artist}</span>
            {item.music.sourceUrl
              ? <a href={item.music.sourceUrl} target="_blank" rel="noopener noreferrer" className="story-music-credit">{musicCredit(item.music)}</a>
              : <span className="story-music-credit">{musicCredit(item.music)}</span>}
          </div>
        )}
        {item.music && blocked && !paused && (
          <button type="button" className="story-sound-tap" onClick={() => { const a = player(); a?.play().then(() => setBlocked(false)).catch(() => {}); }}>
            <Icon name="volume" size={18} /> {tr('Toque para ouvir')}
          </button>
        )}
        {pop && <span className="story-pop" aria-hidden="true">{pop}</span>}
        {group.mine ? (
          <div className="story-bottom">
            <button type="button" className="story-pill" onClick={openViews}>
              <Icon name="users" size={18} /> {trx('Visto por {0}{1}', item.views ?? 0, item.reactions ? ` · ${item.reactions} ❤️` : '')}
            </button>
            <button type="button" className="story-pill" onClick={openComments} aria-label={tr('Comentários: {0}', item.comments || 0)}>
              <Icon name="comment" size={18} /> {item.comments || 0}
            </button>
            <button type="button" className="story-icon-btn" aria-label={tr('Apagar story')} onClick={() => setSheet('delete')}><Icon name="trash" size={20} /></button>
          </div>
        ) : (
          <div className="story-bottom story-interact">
            <button type="button" className="story-comment-pill" onClick={openComments}>
              <Icon name="comment" size={18} /> {item.comments ? tr('Comentários ({0})', item.comments) : tr('Comentar…')}
            </button>
            <button type="button" className={`story-icon-btn story-heart${item.myReactions?.includes('heart') ? ' is-on' : ''}`}
              aria-label={item.myReactions?.includes('heart') ? tr('Descurtir') : tr('Curtir')} aria-pressed={!!item.myReactions?.includes('heart')} onClick={() => toggleReaction('heart')}>
              <Icon name="heart" size={24} />
            </button>
            <button type="button" className="story-icon-btn" aria-label={tr('Reagir')} onClick={() => setSheet(sheet === 'react' ? 'none' : 'react')}>
              <span className="story-emoji-btn" aria-hidden="true">😊</span>
            </button>
            <button type="button" className="story-icon-btn" aria-label={tr('Repostar no meu story')} onClick={() => setSheet('repost')}><Icon name="share" size={22} /></button>
            {leader && <button type="button" className="story-icon-btn" aria-label={tr('Apagar story')} onClick={() => setSheet('delete')}><Icon name="trash" size={20} /></button>}
          </div>
        )}
        {sheet === 'react' && (
          <div className="story-react-tray" role="group" aria-label={tr('Reagir ao story')}>
            {REACTIONS.map(r => (
              <button key={r.type} type="button" className={`story-react${item.myReactions?.includes(r.type) ? ' is-on' : ''}`} aria-label={r.label} aria-pressed={!!item.myReactions?.includes(r.type)} onClick={() => toggleReaction(r.type)}>{r.emoji}</button>
            ))}
          </div>
        )}
        {sheet === 'comments' && (
          <div className="story-sheet story-comments" role="region" aria-label={tr('Comentários')}>
            <div className="story-sheet-head"><strong>{tr('Comentários')}</strong><button type="button" className="story-icon-btn is-dark" aria-label={tr('Fechar comentários')} onClick={() => setSheet('none')}><Icon name="close" size={20} /></button></div>
            {comments === null ? <span uk-spinner="ratio: 0.7"></span> : comments.length === 0 ? <p className="muted" style={{ margin: '0 0 8px' }}>{tr('Seja o primeiro a comentar.')}</p> : (
              <ul className="story-comment-list">
                {comments.map(c => (
                  <li key={c.id}>
                    <Avatar name={c.user.name} profileImage={c.user.profileImage} size={30} />
                    <span className="story-comment-body"><strong>{firstName(c.user.name)}</strong> <MentionText text={c.text} onOpen={onClose} /><span className="muted"> · {storyAgo(c.createdAt)}</span></span>
                    {c.canDelete && <button type="button" className="story-icon-btn is-dark" aria-label={tr('Apagar comentário')} onClick={() => deleteComment(c)}><Icon name="trash" size={16} /></button>}
                  </li>
                ))}
              </ul>
            )}
            <form className="story-comment-form" onSubmit={sendComment}>
              <MentionInput className="form-input" mentions={mentions} dark aria-label={tr('Escreva um comentário')} placeholder={tr('Comentar… (@ para marcar)')} maxLength={300} value={draft} onChange={setDraft} />
              <button type="submit" className="uk-button uk-button-primary" disabled={!draft.trim() || sending} aria-label={tr('Enviar comentário')}><Icon name="send" size={18} /></button>
            </form>
            <p className="form-hint" style={{ margin: '6px 0 0' }}>{tr('Todo mundo que vê o story lê os comentários. Somem junto com o story.')}</p>
          </div>
        )}
        {sheet === 'repost' && (
          <div className="story-sheet" role="alertdialog" aria-label={tr('Repostar')}>
            <p style={{ marginTop: 0 }}>{tr('Repostar no seu story? Ele aparece com o nome de {0} e fica 24 horas.', firstName(item.sharedFrom?.name || group.author.name))}</p>
            <div className="story-actions">
              <button type="button" className="uk-button uk-button-primary" onClick={repost}>{tr('Repostar')}</button>
              <button type="button" className="uk-button uk-button-default" onClick={() => setSheet('none')}>{tr('Cancelar')}</button>
            </div>
          </div>
        )}
        {sheet === 'views' && (
          <div className="story-sheet" role="region" aria-label={tr('Quem viu')}>
            <div className="story-sheet-head"><strong>{trx('Visto por {0}', viewers?.length ?? item.views ?? 0)}</strong><button type="button" className="story-icon-btn is-dark" aria-label={tr('Fechar lista')} onClick={() => setSheet('none')}><Icon name="close" size={20} /></button></div>
            {viewers === null ? <span uk-spinner="ratio: 0.7"></span> : viewers.length === 0 ? <p className="muted" style={{ margin: 0 }}>{tr('Ninguém viu ainda.')}</p> : (
              <ul className="story-viewers">
                {viewers.map(v => (
                  <li key={v.id}><Avatar name={v.name} profileImage={v.profileImage} size={32} /><span>{v.name}{v.reactions?.length ? <span className="story-viewer-reacts" aria-label={tr('Reagiu')}> {v.reactions.map(t => EMOJI[t] || '').join('')}</span> : null}</span><span className="muted">{storyAgo(v.viewedAt)}</span></li>
                ))}
              </ul>
            )}
          </div>
        )}
        {sheet === 'delete' && (
          <div className="story-sheet" role="alertdialog" aria-label={tr('Apagar story')}>
            <p style={{ marginTop: 0 }}>{tr('{0} Some para todo mundo.', group.mine ? tr('Apagar este story?') : tr('Apagar o story de {0}?', firstName(group.author.name)))}</p>
            <div className="story-actions">
              <button type="button" className="uk-button uk-button-danger" onClick={remove}>{tr('Apagar')}</button>
              <button type="button" className="uk-button uk-button-default" onClick={() => setSheet('none')}>{tr('Cancelar')}</button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};

/* ─── A barra de stories no topo do feed ───────────────────── */
export const StoriesBar: React.FC = () => {
  const { user } = useAuth();
  const [groups, setGroups] = useState<StoryGroup[] | null>(null);
  const [open, setOpen] = useState<{ list: StoryGroup[]; start: number } | null>(null);
  const [composing, setComposing] = useState(false);
  const load = useCallback(() => { api.getStories().then(res => setGroups(res.data || [])).catch(() => setGroups([])); }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 2 * 60 * 1000);
    // Repostou um story: a barra atualiza na hora
    window.addEventListener('fourux:stories', load);
    return () => { clearInterval(t); window.removeEventListener('fourux:stories', load); };
  }, [load]);
  if (!user || groups === null) return null;
  const mine = groups.find(g => g.mine);
  const others = groups.filter(g => !g.mine);
  const ordered = mine ? [mine, ...others] : others;
  const watch = (g: StoryGroup) => {
    unlockStoryAudio();
    setOpen({ list: ordered.map(x => ({ ...x, items: [...x.items] })), start: ordered.indexOf(g) });
  };

  return (
    <section className="stories-bar" aria-label={tr('Stories')}>
      <div className="stories-scroll">
        <div className="story-bubble is-me">
          <button type="button" className={`story-ring${mine ? ' is-mine' : ' is-empty'}`} aria-label={mine ? tr('Ver seu story') : tr('Criar story')} onClick={() => (mine ? watch(mine) : setComposing(true))}>
            <Avatar name={user.name} profileImage={user.profileImage} size={58} />
          </button>
          <button type="button" className="story-add" aria-label={tr('Novo story')} onClick={() => setComposing(true)}><Icon name="plus" size={14} /></button>
          <span className="story-name">{tr('Seu story')}</span>
        </div>
        <RadioBubble />
        {others.map(g => (
          <button key={g.author.id} type="button" className="story-bubble" onClick={() => watch(g)} aria-label={tr('Story de {0}{1}', g.author.name, g.allSeen ? '' : tr(', novo'))}>
            <span className={`story-ring${g.allSeen ? ' is-seen' : ''}`}><Avatar name={g.author.name} profileImage={g.author.profileImage} size={58} /></span>
            <span className="story-name">{firstName(g.author.name)}</span>
          </button>
        ))}
      </div>
      {open && <StoryViewer groups={open.list} start={open.start} onClose={() => { setOpen(null); load(); }} />}
      {composing && <StoryComposer onClose={() => setComposing(false)} onDone={load} />}
    </section>
  );
};

export default StoriesBar;
