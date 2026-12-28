import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import UIkit from 'uikit';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { PostCard, Post, PostReactions, EMPTY_REACTIONS } from '../components/FeedCards';
import { announcePoints } from '../components/Scoreboard';
import Modal from '../components/Modal';
import Icon from '../components/Icon';
import { tr } from '../lib/i18n';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

/** Uma publicação sozinha: abre pelo aviso de marcação ou de @menção. */
const PostPage = () => {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [post, setPost] = useState<Post | null>(null);
  const [missing, setMissing] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);

  useEffect(() => {
    setPost(null); setMissing(false);
    api.getPost(id).then(res => setPost(res.data)).catch(() => setMissing(true));
  }, [id]);

  if (!user) return null;
  const me = { id: user.id, name: user.name, role: user.role, churchId: user.churchId, profileImage: user.profileImage };
  const patch = (change: (p: Post) => Post) => setPost(p => (p ? change(p) : p));

  const onReact = async (_: string, type: keyof PostReactions, hasReacted: boolean) => {
    const apply = (p: Post, add: boolean) => {
      const reactions = { ...(p.reactions ?? EMPTY_REACTIONS) };
      reactions[type] = Math.max(0, reactions[type] + (add ? 1 : -1));
      const mine = p.myReactions ?? [];
      return { ...p, reactions, myReactions: add ? [...mine, type] : mine.filter(r => r !== type) };
    };
    patch(p => apply(p, !hasReacted));
    try {
      if (hasReacted) await api.removeReaction(id, type);
      else { await api.reactToPost(id, type); announcePoints(); }
    } catch (err: any) { patch(p => apply(p, hasReacted)); notify(err.message || tr('Não foi possível reagir')); }
  };
  const onComment = async (_: string, content: string) => {
    try {
      const res = await api.addComment(id, { content });
      if (res.success) patch(p => ({ ...p, comments: [...p.comments, res.data] }));
      return true;
    } catch (err: any) { notify(err.message || tr('Não foi possível comentar')); return false; }
  };
  const onDeleteComment = async (_: string, commentId: string) => {
    if (!confirm(tr('Excluir este comentário?'))) return;
    try {
      await api.deleteComment(id, commentId);
      patch(p => ({ ...p, comments: p.comments.filter(c => c.id !== commentId) }));
    } catch (err: any) { notify(err.message || tr('Não foi possível excluir o comentário')); }
  };
  const onDelete = async () => {
    if (!confirm(tr('Excluir esta publicação?'))) return;
    try { await api.deletePost(id); notify(tr('Publicação excluída'), 'success'); navigate('/'); } catch (err: any) { notify(err.message || tr('Não foi possível excluir')); }
  };
  const onPin = async (_: string, isPinned: boolean) => {
    try { await api.pinPost(id, !isPinned); patch(p => ({ ...p, isPinned: !isPinned })); } catch (err: any) { notify(err.message || tr('Não foi possível concluir')); }
  };
  const onDonated = async (_: string, donated: boolean) => {
    try { const res = await api.setDonated(id, donated); patch(p => ({ ...p, donatedAt: res.data.donatedAt })); } catch (err: any) { notify(err.message || tr('Não foi possível concluir')); }
  };

  return (
    <div className="page is-narrow">
      <button type="button" className="ghost-btn" style={{ paddingLeft: 0, marginBottom: '8px' }} onClick={() => navigate('/')}>
        <Icon name="arrow-left" size={18} /> {tr('Voltar ao feed')}
      </button>
      {missing ? (
        <div className="card empty-state"><p>{tr('Esta publicação não existe mais.')}</p></div>
      ) : !post ? (
        <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>
      ) : (
        <div className="feed-list">
          <PostCard post={post} me={me} openComments onReact={onReact} onComment={onComment} onDeleteComment={onDeleteComment}
            onDelete={onDelete} onPin={onPin} onDonated={onDonated} onOpenImage={setViewer} />
        </div>
      )}
      {viewer && (
        <Modal title={tr('Imagem da publicação')} hideTitle variant="media" onClose={() => setViewer(null)}>
          <img src={viewer} alt="" className="media-full" />
        </Modal>
      )}
    </div>
  );
};

export default PostPage;
