import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import UIkit from 'uikit';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { FEED_CHANGED_EVENT } from '../lib/community';
import { VIDEO_CATEGORIES, VideoCategory, VideoRights, NO_VIDEO_RIGHTS } from '../lib/youtube';
import { VideoCard, Video, Me } from '../components/FeedCards';
import { useComposer } from '../components/Composer';
import { CommunityTabs } from '../components/SectionTabs';
import PageHeader from '../components/PageHeader';
import EmptyState from '../components/EmptyState';
import Avatar from '../components/Avatar';
import Icon from '../components/Icon';
import { tr } from '../lib/i18n';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });
const CATEGORIES = Object.keys(VIDEO_CATEGORIES) as VideoCategory[];
const time = (iso: string) => new Date(iso).getTime();

interface Data { videos: Video[]; waiting: Video[]; can: VideoRights }

/** Todos os vídeos, separados por categoria (Anúncio, Culto, Louvor), do mais novo para o mais antigo. */
const Videos: React.FC = () => {
  const { user } = useAuth();
  const { openComposer } = useComposer();
  const [params, setParams] = useSearchParams();
  const focusId = params.get('v');
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<VideoCategory | null>(null);
  const [lit, setLit] = useState<string | null>(null);
  const scrolled = useRef<string | null>(null);

  const load = useCallback(() => api.getVideos()
    .then(res => setData({ videos: res.data?.videos || [], waiting: res.data?.waiting || [], can: res.data?.can || NO_VIDEO_RIGHTS }))
    .catch(() => { setData({ videos: [], waiting: [], can: NO_VIDEO_RIGHTS }); notify(tr('Não foi possível carregar os vídeos')); }), []);

  useEffect(() => { load(); }, [load]);
  // Vídeo novo postado pelo botão de publicar: a lista atualiza sozinha
  useEffect(() => {
    const onChange = (e: Event) => { if ((e as CustomEvent).detail?.kind === 'video') load(); };
    window.addEventListener(FEED_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(FEED_CHANGED_EVENT, onChange);
  }, [load]);

  const videos = data?.videos || [];
  const counts = useMemo(() => CATEGORIES.reduce((acc, c) => ({ ...acc, [c]: videos.filter(v => v.category === c).length }), {} as Record<VideoCategory, number>), [videos]);

  // Aba inicial: a do vídeo do aviso (?v=) ou a primeira com vídeos
  useEffect(() => {
    if (!data) return;
    const target = focusId ? [...data.videos, ...data.waiting].find(v => v.id === focusId) : null;
    if (target && scrolled.current !== target.id) {
      setTab(target.category);
      return;
    }
    if (!tab) setTab(CATEGORIES.find(c => counts[c] > 0) || 'anuncio');
  }, [data, focusId, counts, tab]);

  // Leva até o vídeo do aviso e destaca por um instante
  useEffect(() => {
    if (!focusId || !data || scrolled.current === focusId) return;
    const el = document.getElementById(`video-card-${focusId}`);
    if (!el) return;
    scrolled.current = focusId;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setLit(focusId);
    const t = window.setTimeout(() => setLit(null), 2400);
    return () => window.clearTimeout(t);
  }, [focusId, data, tab]);

  if (!user) return null;
  const me: Me = { id: user.id, name: user.name, role: user.role, churchId: user.churchId ?? null, profileImage: user.profileImage };
  const can = data?.can || NO_VIDEO_RIGHTS;
  const shown = tab ? videos.filter(v => v.category === tab).sort((a, b) => time(b.createdAt) - time(a.createdAt)) : [];

  const review = async (video: Video, status: 'approved' | 'rejected') => {
    let reason: string | undefined;
    if (status === 'rejected') {
      const answer = prompt(tr('Recusar "{0}"? Escreva o motivo para o autor (opcional):', video.title));
      if (answer === null) return;
      reason = answer;
    }
    try {
      await api.reviewVideo(video.id, status, reason);
      notify(status === 'approved' ? tr('Vídeo aprovado') : tr('Vídeo recusado'), 'success');
      load();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível concluir'));
    }
  };

  const remove = async (video: Video) => {
    if (!confirm(tr('Apagar o vídeo "{0}"?', video.title))) return;
    try {
      await api.deleteVideo(video.id);
      setData(prev => prev && { ...prev, videos: prev.videos.filter(v => v.id !== video.id), waiting: prev.waiting.filter(v => v.id !== video.id) });
      if (focusId === video.id) setParams({}, { replace: true });
      notify(tr('Vídeo apagado'), 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível apagar'));
    }
  };

  const pin = async (video: Video, pinned: boolean) => {
    try {
      const res = await api.pinVideo(video.id, pinned);
      const pinnedAt = res.data?.pinnedAt ?? (pinned ? new Date().toISOString() : null);
      setData(prev => prev && { ...prev, videos: prev.videos.map(v => (v.id === video.id ? { ...v, pinnedAt } : v)) });
      notify(pinned ? tr('Vídeo fixado no topo do feed') : tr('Vídeo desafixado'), 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível concluir'));
    }
  };

  const card = (video: Video) => (
    <div key={video.id} id={`video-card-${video.id}`} className={`video-slot${lit === video.id ? ' is-lit' : ''}`}>
      <VideoCard video={video} me={me} onReview={review} onDelete={remove} onPin={pin} />
    </div>
  );

  return (
    <div className="page is-medium">
      <CommunityTabs />
      <PageHeader
        title={tr('Vídeos')}
        subtitle={tr('Anúncios, cultos e louvores. Toca aqui mesmo, sem sair da Fourux.')}
        actions={(
          <>
            {!!data?.videos.some(v => v.format === 'short') && (
              <Link to="/reels" className="uk-button uk-button-default"><Icon name="play-circle" size={18} /> {tr('Reels')}</Link>
            )}
            {!!user.churchId && (
              <button type="button" className="uk-button uk-button-primary" onClick={() => openComposer('video')}>
                <Icon name="videos" size={18} /> {can.direct ? tr('Postar vídeo') : tr('Enviar vídeo')}
              </button>
            )}
          </>
        )}
      />

      {data === null ? (
        <div className="loading-block" role="status" aria-label={tr('Carregando vídeos')}><span uk-spinner="ratio: 1"></span></div>
      ) : (
        <>
          {data.waiting.length > 0 && (
            <section className="section" aria-labelledby="videos-waiting">
              <h2 id="videos-waiting" className="list-label">{can.manage ? tr('Para você aprovar') : tr('Esperando aprovação')} · {data.waiting.length}</h2>
              <div className="video-list">{data.waiting.map(card)}</div>
            </section>
          )}

          <div className="bible-segment video-tabs" role="tablist" aria-label={tr('Categoria')}>
            {CATEGORIES.map(c => (
              <button key={c} type="button" role="tab" aria-selected={tab === c}
                className={`bible-segment-btn${tab === c ? ' is-active' : ''}`} onClick={() => setTab(c)}>
                {VIDEO_CATEGORIES[c]} <span className="bible-count">{counts[c]}</span>
              </button>
            ))}
          </div>

          {shown.length === 0 ? (
            <div className="card">
              <EmptyState icon="videos" title={tr('Ainda não há vídeos de {0}', tab ? VIDEO_CATEGORIES[tab] : '')}
                text={can.direct ? tr('Toque em "Postar vídeo": do celular ou com o link do YouTube.') : undefined} />
            </div>
          ) : (
            <div className="video-list" role="tabpanel">{shown.map(card)}</div>
          )}

          {can.manage && <VideoPosters churchId={user.churchId!} />}
        </>
      )}
    </div>
  );
};

/** Liderança: quem pode postar Anúncio e avisar a mocidade no celular (só adultos ativos). Vídeo comum todos postam direto. */
const VideoPosters: React.FC<{ churchId: string }> = ({ churchId }) => {
  const [posters, setPosters] = useState<{ id: string; name: string; profileImage?: string | null }[] | null>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [pick, setPick] = useState('');
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    api.getVideoPosters().then(res => setPosters(res.data || [])).catch(() => setPosters([]));
    api.getChurchMembers(churchId).then(res => setMembers(res.data || [])).catch(() => setMembers([]));
  }, [churchId]);

  const ids = new Set((posters || []).map(p => p.id));
  const eligible = members
    .filter(m => m.role === 'member' && !m.isMinor && (m.status || 'active') === 'active' && !ids.has(m.id))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt'));

  const change = async (id: string, allowed: boolean) => {
    setSaving(id);
    try {
      const res = await api.setVideoPoster(id, allowed);
      const person = members.find(m => m.id === id) || (posters || []).find(p => p.id === id);
      setPosters(prev => {
        const rest = (prev || []).filter(p => p.id !== id);
        return allowed && person ? [...rest, { id, name: person.name, profileImage: person.profileImage }].sort((a, b) => a.name.localeCompare(b.name, 'pt')) : rest;
      });
      setPick('');
      notify(res.message || (allowed ? tr('Liberado') : tr('Liberação retirada')), 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível mudar'));
    } finally {
      setSaving(null);
    }
  };

  return (
    <section className="section video-posters" aria-labelledby="video-posters">
      <h2 id="video-posters" className="list-label">{tr('Quem posta anúncio e avisa a mocidade')}</h2>
      <div className="card">
        <p className="form-hint video-posters-note">{tr('Todos já postam vídeo direto. Os líderes também postam Anúncio e a mocidade recebe aviso no celular. Aqui você libera mais alguém para isso.')}</p>
        {posters === null ? (
          <div className="loading-block"><span uk-spinner="ratio: 0.8"></span></div>
        ) : (
          <>
            {posters.map(p => (
              <div key={p.id} className="list-row">
                <Avatar name={p.name} profileImage={p.profileImage} size={36} />
                <span className="list-row-title" style={{ flex: 1, minWidth: 0 }}><span className="truncate">{p.name}</span></span>
                <button type="button" className="uk-button uk-button-default uk-button-small" disabled={saving === p.id} onClick={() => change(p.id, false)}>{tr('Tirar')}</button>
              </div>
            ))}
            <div className="video-posters-add">
              <label className="visually-hidden" htmlFor="video-poster-pick">{tr('Liberar alguém')}</label>
              <select id="video-poster-pick" className="uk-select" value={pick} onChange={e => setPick(e.target.value)} disabled={!eligible.length}>
                <option value="">{eligible.length ? tr('Escolha quem liberar…') : tr('Ninguém mais para liberar')}</option>
                {eligible.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              <button type="button" className="uk-button uk-button-primary" disabled={!pick || saving === pick} onClick={() => change(pick, true)}>{tr('Liberar')}</button>
            </div>
          </>
        )}
      </div>
    </section>
  );
};

export default Videos;
