import React from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon';
import { Video } from './FeedCards';
import { youtubeThumbnail } from '../lib/youtube';

// Faixa "Vídeos" no topo do feed: os mais novos lado a lado, para nenhum sumir no meio das publicações
const DAY_MS = 24 * 60 * 60 * 1000;
const firstName = (name?: string) => (name || '').trim().split(/\s+/)[0] || '';

const VideoStrip: React.FC<{ videos: Video[] }> = ({ videos }) => {
  const list = videos
    .filter(v => v.status === 'approved')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 12);
  if (!list.length) return null;
  const now = Date.now();
  return (
    <section className="card video-strip-card" aria-labelledby="video-strip-title">
      <div className="card-head">
        <h2 id="video-strip-title"><Icon name="play-circle" size={20} /> Vídeos</h2>
        <Link className="section-link" to="/videos">Ver todos</Link>
      </div>
      <ul className="video-strip">
        {list.map(v => {
          const thumb = v.provider === 'upload' ? v.thumbnailUrl : youtubeThumbnail(v.sourceId);
          const fresh = now - new Date(v.createdAt).getTime() < DAY_MS;
          const to = v.format === 'short' ? `/reels?v=${encodeURIComponent(v.id)}` : `/videos?v=${encodeURIComponent(v.id)}`;
          return (
            <li key={v.id}>
              <Link to={to} className="video-tile" aria-label={`${v.title}, de ${v.author?.name || 'alguém'}`}>
                {thumb ? <img src={thumb} alt="" loading="lazy" decoding="async" /> : <span className="video-tile-blank" aria-hidden="true" />}
                <span className="video-tile-play" aria-hidden="true"><Icon name="play" size={18} /></span>
                {fresh && <span className="video-tile-new">Novo</span>}
                <span className="video-tile-info" aria-hidden="true">
                  <span className="video-tile-title">{v.title}</span>
                  <span className="video-tile-author">{firstName(v.author?.name)}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default VideoStrip;
