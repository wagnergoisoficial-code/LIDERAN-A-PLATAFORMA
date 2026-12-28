import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Avatar from '../components/Avatar';
import Icon from '../components/Icon';
import type { Video } from '../components/FeedCards';
import { VIDEO_CATEGORIES } from '../lib/youtube';
import { announcePoints } from '../components/Scoreboard';
import { MentionInput, MentionText, TagLine, useMentions } from '../components/Tags';
import { tr } from '../lib/i18n';

// Reels: os vídeos em pé (curtos), um por tela. Arrasta para cima para o próximo; toca sozinho.
type Comment = NonNullable<Video['comments']>[number];

const ytReel = (id: string, muted: boolean) =>
  `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=${muted ? 1 : 0}&loop=1&playlist=${id}&playsinline=1&controls=0&modestbranding=1&rel=0`;
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

const Reel: React.FC<{
  video: Video; index: number; active: boolean; near: boolean; muted: boolean;
  onMuted: (m: boolean) => void; onComments: (v: Video) => void; onShare: (v: Video) => void;
}> = ({ video, index, active, near, muted, onMuted, onComments, onShare }) => {
  const ref = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(false);
  const [hearts, setHearts] = useState(video.reactions?.heart ?? 0);
  const [liked, setLiked] = useState(!!video.myReactions?.includes('heart'));
  const [pop, setPop] = useState(false);
  const upload = video.provider === 'upload' && !!video.fileUrl;

  // Só o reel da tela toca; os outros param e voltam para o começo
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (active && !paused) {
      el.muted = muted;
      el.play().catch(() => {
        // O celular não deixou tocar com som sozinho: toca sem som e mostra o botão de som
        el.muted = true;
        onMuted(true);
        el.play().catch(() => setPaused(true));
      });
    } else {
      el.pause();
      if (!active) { el.currentTime = 0; setPaused(false); }
    }
  }, [active, paused, muted, onMuted]);

  const like = async () => {
    const on = liked;
    setLiked(!on);
    setHearts(h => Math.max(0, h + (on ? -1 : 1)));
    if (!on) { setPop(true); setTimeout(() => setPop(false), 800); }
    try {
      if (on) await api.unreactVideo(video.id, 'heart');
      else { await api.reactToVideo(video.id, 'heart'); announcePoints(); }
    } catch {
      setLiked(on);
      setHearts(h => Math.max(0, h + (on ? 1 : -1)));
    }
  };

  return (
    <section className="reel" data-i={index} aria-label={tr('Reel {0}: {1}', index + 1, video.title)}>
      {upload ? (
        <video ref={ref} className="reel-media" src={near ? video.fileUrl : undefined} poster={video.thumbnailUrl || undefined}
          playsInline loop preload={near ? 'auto' : 'none'} onClick={() => setPaused(p => !p)} onDoubleClick={() => !liked && like()} />
      ) : active ? (
        <iframe className="reel-media" src={ytReel(video.sourceId, muted)} title={video.title}
          allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" />
      ) : (
        <img className="reel-media is-cover" src={`https://i.ytimg.com/vi/${video.sourceId}/hqdefault.jpg`} alt="" loading="lazy" />
      )}
      {upload && paused && active && (
        <button type="button" className="reel-play" aria-label={tr('Continuar')} onClick={() => setPaused(false)}><Icon name="play" size={44} /></button>
      )}
      {pop && <span className="reel-pop" aria-hidden="true">❤️</span>}

      <div className="reel-info">
        <span className="reel-author">
          <Avatar name={video.author?.name || tr('Fourux')} profileImage={video.author?.profileImage} size={34} />
          <strong>{video.author?.name || tr('Fourux')}</strong>
          <span className="reel-chip">{VIDEO_CATEGORIES[video.category] || tr('Vídeo')}</span>
        </span>
        <p className="reel-title">{video.title}</p>
        <TagLine tags={video.tags} className="is-dark" />
        {video.description && <p className="reel-desc">{video.description}</p>}
      </div>

      <div className="reel-side">
        <button type="button" className={`reel-action${liked ? ' is-on' : ''}`} aria-pressed={liked} aria-label={liked ? tr('Descurtir') : tr('Curtir')} onClick={like}>
          <Icon name="heart" size={30} /><span>{hearts}</span>
        </button>
        <button type="button" className="reel-action" aria-label={tr('Comentários')} onClick={() => onComments(video)}>
          <Icon name="comment" size={30} /><span>{video.comments?.length ?? 0}</span>
        </button>
        <button type="button" className="reel-action" aria-label={tr('Compartilhar')} onClick={() => onShare(video)}>
          <Icon name="share" size={30} /><span>{tr('Enviar')}</span>
        </button>
      </div>
    </section>
  );
};

const Reels: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const start = params.get('v');
  const [list, setList] = useState<Video[] | null>(null);
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(false);
  const [open, setOpen] = useState<Video | null>(null);
  const [text, setText] = useState('');
  const mentions = useMentions();
  const [sending, setSending] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.getVideos()
      .then(res => setList(((res.data?.videos || []) as Video[]).filter(v => v.format === 'short')))
      .catch(() => setList([]));
  }, []);

  // Veio de um vídeo do feed: abre nele
  useEffect(() => {
    if (!list?.length || !start) return;
    const i = list.findIndex(v => v.id === start);
    if (i > 0) {
      (box.current?.children[i] as HTMLElement | undefined)?.scrollIntoView({ block: 'start' });
      setActive(i);
    }
  }, [list, start]);

  // O reel que ocupa a tela é o que toca
  useEffect(() => {
    if (!list?.length || !box.current) return;
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => { if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i)); });
    }, { root: box.current, threshold: 0.6 });
    box.current.querySelectorAll('.reel').forEach(el => io.observe(el));
    return () => io.disconnect();
  }, [list]);

  // Esc fecha; setas trocam de reel (computador)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea')) return;
      if (e.key === 'Escape') { if (open) setOpen(null); else navigate(-1); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const next = Math.max(0, Math.min((list?.length || 1) - 1, active + (e.key === 'ArrowDown' ? 1 : -1)));
        (box.current?.children[next] as HTMLElement | undefined)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, list, active, navigate]);

  const onMuted = useCallback((m: boolean) => setMuted(m), []);
  const share = async (v: Video) => {
    const url = `${window.location.origin}/reels?v=${encodeURIComponent(v.id)}`;
    try {
      if (navigator.share) await navigator.share({ title: v.title, url });
      else { await navigator.clipboard.writeText(url); alertCopied(); }
    } catch { /* fechou o compartilhar */ }
  };
  const alertCopied = () => { const el = document.querySelector('.reels-toast'); if (el) { el.classList.add('is-on'); setTimeout(() => el.classList.remove('is-on'), 1500); } };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || sending || !open) return;
    setSending(true);
    try {
      const res = await api.commentVideo(open.id, mentions.encode(t));
      const c = res.data as Comment;
      open.comments = [...(open.comments || []), c];
      setOpen({ ...open });
      setList(l => (l || []).map(v => (v.id === open.id ? { ...v, comments: open.comments } : v)));
      setText('');
      mentions.reset();
      announcePoints();
    } catch { /* aviso abaixo */ } finally { setSending(false); }
  };

  return (
    <div className="reels" role="dialog" aria-label={tr('Reels')}>
      <div className="reels-top">
        <button type="button" className="reel-icon" aria-label={tr('Voltar')} onClick={() => navigate(-1)}><Icon name="arrow-left" size={24} /></button>
        <strong>{tr('Reels')}</strong>
        <button type="button" className="reel-icon" aria-label={muted ? tr('Ligar o som') : tr('Tirar o som')} aria-pressed={!muted} onClick={() => setMuted(m => !m)}>
          <Icon name={muted ? 'mute' : 'volume'} size={24} />
        </button>
      </div>

      {list === null ? (
        <div className="reels-empty"><span uk-spinner="ratio: 1.2"></span></div>
      ) : list.length === 0 ? (
        <div className="reels-empty">
          <Icon name="videos" size={44} />
          <p><strong>{tr('Ainda não tem reels')}</strong></p>
          <p>{tr('Grave um vídeo em pé pelo celular em Publicar → Gravar vídeo. Vídeos em pé viram reels.')}</p>
          <button type="button" className="uk-button uk-button-primary" onClick={() => navigate('/videos')}>{tr('Ver os vídeos')}</button>
        </div>
      ) : (
        <div className="reels-track" ref={box}>
          {list.map((v, i) => (
            <Reel key={v.id} video={v} index={i} active={i === active} near={Math.abs(i - active) <= 1}
              muted={muted} onMuted={onMuted} onComments={setOpen} onShare={share} />
          ))}
        </div>
      )}

      {open && (
        <div className="reels-sheet" role="region" aria-label={tr('Comentários do reel')}>
          <div className="reels-sheet-head">
            <strong>{tr('Comentários')}</strong>
            <button type="button" className="reel-icon is-dark" aria-label={tr('Fechar comentários')} onClick={() => setOpen(null)}><Icon name="close" size={20} /></button>
          </div>
          {(open.comments || []).length === 0 ? <p className="muted">{tr('Seja o primeiro a comentar.')}</p> : (
            <ul className="story-comment-list">
              {(open.comments || []).map(c => (
                <li key={c.id}>
                  <Avatar name={c.userName} profileImage={c.userProfileImage} size={30} />
                  <span className="story-comment-body"><strong>{firstName(c.userName)}</strong> <MentionText text={c.content} /></span>
                </li>
              ))}
            </ul>
          )}
          {user?.churchId && (
            <form className="story-comment-form" onSubmit={send}>
              <MentionInput className="form-input" mentions={mentions} aria-label={tr('Escreva um comentário')} placeholder={tr('Comentar… (@ para marcar)')} maxLength={1000} value={text} onChange={setText} />
              <button type="submit" className="uk-button uk-button-primary" disabled={!text.trim() || sending} aria-label={tr('Enviar comentário')}><Icon name="send" size={18} /></button>
            </form>
          )}
        </div>
      )}
      <div className="reels-toast" role="status">{tr('Link copiado')}</div>
    </div>
  );
};

export default Reels;
