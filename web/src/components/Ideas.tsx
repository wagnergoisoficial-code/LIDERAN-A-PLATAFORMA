import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import UIkit from 'uikit';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { timeAgo } from '../lib/format';
import Avatar from './Avatar';
import Icon from './Icon';
import MoreMenu from './MoreMenu';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

export interface Idea {
  id: string; title: string; description?: string | null; createdAt: string; votingEndsAt: string;
  status: 'open' | 'yes' | 'no'; voting: boolean; decisionNote?: string | null; decidedAt?: string | null;
  yes: number; no: number; myVote: boolean | null;
  author: { id: string; name: string; profileImage?: string | null };
}

const daysLeft = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000));

/** Ideia do Vértice: voto secreto Sim/Não (o resultado aparece depois de votar) e a resposta da liderança. */
export const IdeaCard: React.FC<{ idea: Idea; onChange: (idea: Idea) => void; onRemove: (id: string) => void }> = ({ idea, onChange, onRemove }) => {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [answering, setAnswering] = useState<'yes' | 'no' | null>(null);
  const [note, setNote] = useState('');
  const leader = user?.role === 'leader' || user?.role === 'admin';
  const total = idea.yes + idea.no;
  // Durante a votação, só vê o resultado quem já votou (para não influenciar)
  const showResult = !idea.voting || idea.myVote !== null || leader;

  const vote = async (value: boolean) => {
    setBusy(true);
    try {
      onChange((await api.voteIdea(idea.id, value)).data);
    } catch (err: any) {
      notify(err.message || 'Não foi possível votar');
    } finally {
      setBusy(false);
    }
  };

  const decide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!answering) return;
    setBusy(true);
    try {
      const res = await api.decideIdea(idea.id, answering, note.trim());
      onChange(res.data);
      setAnswering(null);
      notify(res.message, 'success');
    } catch (err: any) {
      notify(err.message || 'Não foi possível responder');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!confirm(`Apagar a ideia "${idea.title}"?`)) return;
    try {
      await api.deleteIdea(idea.id);
      onRemove(idea.id);
    } catch (err: any) {
      notify(err.message || 'Não foi possível apagar');
    }
  };

  const yesPct = total ? Math.round((idea.yes / total) * 100) : 0;

  return (
    <article className={`card idea idea-${idea.status}`} aria-labelledby={`idea-${idea.id}`}>
      <header className="idea-head">
        <span className="idea-tag"><Icon name="sparkles" size={14} /> Ideia do Vértice</span>
        {(idea.author.id === user?.id || leader) && (
          <MoreMenu label={`Opções da ideia ${idea.title}`} actions={[{ label: 'Apagar ideia', icon: 'trash', danger: true, onSelect: remove }]} />
        )}
      </header>
      <h3 id={`idea-${idea.id}`} className="idea-title">{idea.title}</h3>
      {idea.description && <p className="idea-text">{idea.description}</p>}
      <p className="idea-by">
        <Avatar name={idea.author.name} profileImage={idea.author.profileImage} size={22} /> {idea.author.name} · {timeAgo(idea.createdAt)}
      </p>

      {idea.voting && (
        <div className="idea-vote" role="group" aria-label="O seu voto">
          <button type="button" className={`idea-btn yes${idea.myVote === true ? ' is-on' : ''}`} aria-pressed={idea.myVote === true} disabled={busy} onClick={() => vote(true)}>
            <Icon name="check" size={18} /> Sim
          </button>
          <button type="button" className={`idea-btn no${idea.myVote === false ? ' is-on' : ''}`} aria-pressed={idea.myVote === false} disabled={busy} onClick={() => vote(false)}>
            <Icon name="close" size={18} /> Não
          </button>
        </div>
      )}

      {showResult ? (
        <div className="idea-result">
          <span className="idea-bar" aria-hidden="true"><span style={{ width: `${yesPct}%` }} /></span>
          <span className="idea-count"><strong>{idea.yes}</strong> Sim · <strong>{idea.no}</strong> Não</span>
        </div>
      ) : (
        <p className="idea-hint">Vote para ver o resultado. O voto é secreto.</p>
      )}

      {idea.status === 'open' && (
        <p className="idea-hint">{idea.voting ? `Votação aberta · ${daysLeft(idea.votingEndsAt) || 'menos de 1'} dia(s)` : 'Votação encerrada · esperando a resposta da liderança'}</p>
      )}

      {idea.status !== 'open' && (
        <div className={`idea-answer ${idea.status}`}>
          <strong>{idea.status === 'yes' ? 'Vai acontecer!' : 'Agora não'}</strong>
          {idea.decisionNote && <span>{idea.decisionNote}</span>}
        </div>
      )}

      {leader && idea.status === 'open' && (
        answering ? (
          <form className="idea-decide" onSubmit={decide}>
            <label className="form-label" htmlFor={`note-${idea.id}`}>
              {answering === 'yes' ? 'Vai acontecer: conte quando e como' : 'Agora não: explique em uma frase'}
            </label>
            <input id={`note-${idea.id}`} className="form-input" maxLength={300} value={note} onChange={e => setNote(e.target.value)}
              placeholder={answering === 'yes' ? 'Ex.: Vai ser no dia 20 de março!' : 'Ex.: Fica para o segundo semestre.'} />
            <span className="idea-decide-row">
              <button type="button" className="form-btn" onClick={() => setAnswering(null)}>Cancelar</button>
              <button type="submit" className="form-btn primary" disabled={busy}>Publicar resposta</button>
            </span>
          </form>
        ) : (
          <div className="idea-decide-row">
            <span className="muted" style={{ fontSize: '13px' }}>A sua resposta:</span>
            <button type="button" className="uk-button uk-button-small uk-button-default" onClick={() => setAnswering('no')}>Agora não</button>
            <button type="button" className="uk-button uk-button-small uk-button-primary" onClick={() => setAnswering('yes')}>Vai acontecer</button>
          </div>
        )
      )}
    </article>
  );
};

/** Lista de ideias (página Ideias e painel do Vértice). */
export const IdeasList: React.FC<{ ideas: Idea[] | null; setIdeas: React.Dispatch<React.SetStateAction<Idea[] | null>>; empty?: React.ReactNode }> = ({ ideas, setIdeas, empty }) => {
  if (ideas === null) return <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>;
  if (!ideas.length) return <>{empty}</>;
  const update = (idea: Idea) => setIdeas(list => (list || []).map(i => (i.id === idea.id ? idea : i)));
  const remove = (id: string) => setIdeas(list => (list || []).filter(i => i.id !== id));
  return <div className="ideas">{ideas.map(i => <IdeaCard key={i.id} idea={i} onChange={update} onRemove={remove} />)}</div>;
};

/** No feed: as ideias em votação em que a pessoa ainda não votou (no máximo 2). */
export const IdeasPeek: React.FC = () => {
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  // As que estavam por votar quando o feed abriu: depois do voto continuam visíveis, com o resultado
  const [shown, setShown] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    api.getIdeas().then(res => {
      if (!alive) return;
      const list: Idea[] = res.data || [];
      setIdeas(list);
      setShown(list.filter(i => i.voting && i.myVote === null).slice(0, 2).map(i => i.id));
    }).catch(() => { if (alive) setIdeas([]); });
    return () => { alive = false; };
  }, []);
  const visible = (ideas || []).filter(i => shown.includes(i.id));
  if (!visible.length) return null;
  return (
    <section className="ideas-peek" aria-label="Ideias do Vértice em votação">
      <IdeasList ideas={visible} setIdeas={setIdeas} />
      <Link to="/ideias" className="ideas-more">Ver todas as ideias <Icon name="chevron-right" size={16} /></Link>
    </section>
  );
};

/* ─── Post especial do Vértice ─── */
export interface Highlight { id: string; content: string; color: string; expiresAt: string; createdAt: string; author?: { id: string; name: string; profileImage?: string | null } }
export const HIGHLIGHT_COLORS: { id: string; label: string }[] = [
  { id: 'vinho', label: 'Vinho' }, { id: 'azul', label: 'Azul' }, { id: 'verde', label: 'Verde' },
  { id: 'roxo', label: 'Roxo' }, { id: 'laranja', label: 'Laranja' }, { id: 'grafite', label: 'Grafite' },
];

export const HighlightCard: React.FC<{ highlight: Highlight; onEnd?: () => void; preview?: boolean }> = ({ highlight, onEnd, preview }) => {
  const { user } = useAuth();
  const canEnd = !preview && onEnd && (highlight.author?.id === user?.id || user?.role === 'leader' || user?.role === 'admin');
  const until = new Date(highlight.expiresAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  return (
    <article className={`highlight hl-${highlight.color}`} aria-label="Post especial do Vértice">
      <header className="highlight-head">
        <span className="highlight-tag"><Icon name="sparkles" size={14} /> Vértice</span>
        {canEnd && <MoreMenu label="Opções do post especial" actions={[{ label: 'Tirar do topo', icon: 'close', onSelect: onEnd! }]} />}
      </header>
      <p className="highlight-text">{highlight.content}</p>
      <p className="highlight-by">{highlight.author?.name || 'Vértice'}{preview ? '' : ` · no topo até ${until}`}</p>
    </article>
  );
};

/** No topo do feed: o post especial do Vértice que estiver no ar. */
export const HighlightTop: React.FC = () => {
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  useEffect(() => {
    let alive = true;
    api.getVerticeHighlight().then(res => { if (alive) setHighlight(res.data || null); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!highlight) return null;
  const end = async () => {
    try {
      await api.endVerticeHighlight(highlight.id);
      setHighlight(null);
    } catch (err: any) {
      notify(err.message || 'Não foi possível tirar o post');
    }
  };
  return <HighlightCard highlight={highlight} onEnd={end} />;
};
