import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { timeAgo, fullDate, plural, timeOnly, dayLabel } from '../lib/format';
import { youtubeThumbnail, youtubeEmbed, VIDEO_CATEGORIES } from '../lib/youtube';
import { backgroundColor, fitsColor, textSize } from '../lib/backgrounds';
import { pop, burst } from '../lib/motion';
import Avatar from './Avatar';
import Icon, { IconName } from './Icon';
import { sectorOf } from '../lib/sectors';
import UIkit from 'uikit';
import MoreMenu, { MenuAction, useDismiss } from './MoreMenu';
import AnimatedNumber from './AnimatedNumber';
import DateChip from './DateChip';
import { sendReport } from './ReportButton';
import Chips from './Chips';
import { api } from '../services/api';
import { MentionInput, MentionText, TagItem, TagLine, useMentions } from './Tags';
import { tr, trx, LOCALE } from '../lib/i18n';

// Respostas rápidas por baixo do campo de comentário (como nas redes sociais)
const QUICK_COMMENTS = [tr('Amém 🙏'), tr('Glória a Deus!'), tr('Que bênção!'), tr('Adorei!'), tr('Ficou top!'), tr('Ficou lindo!'), tr('Deus abençoe!'), tr('Estou orando por você')];

/* ─── Tipos do feed ─────────────────────────────────────────── */
export interface Comment { id: string; content: string; userId: string; userName: string; userProfileImage?: string; createdAt: string }
export interface PostReactions { amen: number; praying: number; heart: number; fire: number; strong: number }
export const EMPTY_REACTIONS: PostReactions = { amen: 0, praying: 0, heart: 0, fire: 0, strong: 0 };
export interface Post {
  id: string; content: string; imageUrl?: string;
  isPinned?: boolean; type?: string; background?: string | null;
  // No topo do feed: fixada, da liderança (últimos 7 dias) ou aniversário recente
  top?: boolean;
  churchId?: string; churchName?: string | null;
  location?: string | null; latitude?: number | null; longitude?: number | null; donatedAt?: string | null;
  userId?: string; userName: string; userProfileImage?: string;
  createdAt: string; comments: Comment[];
  reactions?: PostReactions; myReactions?: string[];
  // Postado em nome de um setor (Liderança, Secretaria, Vértice, Projeto Ester)
  sector?: string | null;
  // Pessoas marcadas
  tags?: TagItem[];
}
export interface Prayer {
  id: string; title: string; content: string; isAnswered: boolean; background?: string | null;
  userId: string | null; prayCount: number; hasPrayed: boolean;
  authorName?: string | null; authorProfileImage?: string | null;
  isMine?: boolean; prayingNames?: string[]; createdAt: string;
  // Anônimo: userId e nome só chegam para quem pediu e para a liderança
  anonymous?: boolean;
}
export interface Devotional {
  id: string; title: string; content: string; verse?: string | null; createdAt: string;
  isActive: boolean; hoursRemaining: number; likeCount?: number; hasLiked?: boolean;
  user?: { id: string; name: string; profileImage?: string };
  // "vertice": escrito pelo Vértice (conselho jovem)
  seal?: string | null;
}
export interface Video {
  id: string; title: string; description?: string | null; category: keyof typeof VIDEO_CATEGORIES; sourceId: string;
  status: 'pending' | 'approved' | 'rejected'; reason?: string | null; createdAt: string;
  // short: Shorts do YouTube (em pé). pinnedAt: fixado no topo pela liderança de quem postou
  format?: 'video' | 'short'; pinnedAt?: string | null;
  // upload: enviado direto do celular (arquivo no Spaces) em vez de link do YouTube
  provider?: 'youtube' | 'upload'; fileUrl?: string; thumbnailUrl?: string | null;
  author: { id: string; name: string; profileImage?: string | null } | null;
  church: { id: string; name: string } | null;
  // Reações e comentários da comunidade de quem vê
  reactions?: PostReactions; myReactions?: string[];
  comments?: { id: string; content: string; createdAt: string; userId: string; userName: string; userProfileImage?: string | null }[];
  // Pessoas marcadas (só a comunidade de quem postou vê)
  tags?: TagItem[];
}
export interface PollOption { id: string; text: string; votes: number; percentage: number; hasVoted: boolean }
export interface Poll {
  id: string; question: string; expiresAt?: string; createdBy: string; createdAt: string;
  totalVotes: number; options: PollOption[]; myVoteOptionId: string | null; isExpired?: boolean;
}
export interface EventItem {
  id: string; title: string; description?: string | null; location?: string | null;
  startDate: string; endDate?: string | null; createdBy: string; createdAt: string;
  goingCount: number; maybeCount: number; myStatus: string | null;
}
export interface Person { id: string; name: string; profileImage?: string | null }
export interface Me { id: string; name: string; role: string; churchId: string | null; profileImage?: string | null }

export const isPinnedPost = (p: Post) => p.isPinned === true || p.type === 'announcement';
const isManager = (me: Me) => me.role === 'leader' || me.role === 'admin';

// O aviso de aniversário fica gravado em português: quem usa outro idioma lê no seu
const postText = (post: Post) => {
  const found = post.type === 'birthday' && /^(Amanhã|Hoje) é aniversário de ([\s\S]+)! 🎂 Deixe sua mensagem de parabéns\.$/.exec(post.content);
  if (!found) return post.content;
  return found[1] === 'Hoje'
    ? tr('Hoje é aniversário de {0}! 🎂 Deixe sua mensagem de parabéns.', found[2])
    : tr('Amanhã é aniversário de {0}! 🎂 Deixe sua mensagem de parabéns.', found[2]);
};

/* ─── Partes comuns ─────────────────────────────────────────── */
interface ItemHeadProps {
  id: string;
  person: Person | null;
  // Post de um setor: o nome do setor em destaque, com a cor dele
  sector?: { label: string; icon: IconName; color: string } | null;
  // Pedido anônimo: sem nome nem foto
  anonymous?: boolean;
  // Perfil só para pessoas da mesma comunidade
  linkProfile: boolean;
  at: string;
  label?: { icon: IconName; text: string };
  extra?: React.ReactNode[];
  actions: MenuAction[];
  menuLabel: string;
}

const ItemHead: React.FC<ItemHeadProps> = ({ id, person, sector, anonymous, linkProfile, at, label, extra = [], actions, menuLabel }) => {
  if (sector) {
    // O setor em destaque; quem postou fica por baixo, com link para o perfil
    const by = person && linkProfile ? <Link to={`/profile/${person.id}`}>{person.name}</Link> : person?.name;
    return (
      <header className="post-head">
        <span className="sector-avatar" style={{ background: sector.color }} aria-hidden="true"><Icon name={sector.icon} size={24} /></span>
        <div className="post-who">
          <span id={id} className="post-author sector-name" style={{ color: sector.color }}>{sector.label}</span>
          <div className="post-meta">
            <time className="post-meta-item" dateTime={at} title={fullDate(at)}>{timeAgo(at)}</time>
            {by && <span className="post-meta-item">{trx('por {0}', by)}</span>}
            {label && <span className="post-meta-item"><Icon name={label.icon} size={14} /> {label.text}</span>}
          </div>
        </div>
        <MoreMenu actions={actions} label={menuLabel} />
      </header>
    );
  }
  const name = anonymous && !person ? tr('Pedido anônimo') : person?.name || tr('Liderança da comunidade');
  const avatar = anonymous && !person
    ? <span className="avatar-anon" aria-hidden="true"><Icon name="lock" size={22} /></span>
    : <Avatar name={name} profileImage={person?.profileImage} size={52} />;
  const profile = person && linkProfile ? `/profile/${person.id}` : null;
  return (
    <header className="post-head">
      {profile ? <Link to={profile} tabIndex={-1} aria-hidden="true">{avatar}</Link> : avatar}
      <div className="post-who">
        {profile
          ? <Link id={id} to={profile} className="post-author">{name}</Link>
          : <span id={id} className="post-author">{name}</span>}
        <div className="post-meta">
          <time className="post-meta-item" dateTime={at} title={fullDate(at)}>{timeAgo(at)}</time>
          {label && <span className="post-meta-item"><Icon name={label.icon} size={14} /> {label.text}</span>}
          {extra.filter(Boolean).map((item, i) => <span key={i} className="post-meta-item">{item}</span>)}
        </div>
      </div>
      <MoreMenu actions={actions} label={menuLabel} />
    </header>
  );
};

const LONG_TEXT = 420;

// Texto longo: mostra as primeiras linhas e "Ver mais"
const ItemText: React.FC<{ text?: string | null; onExpand?: () => void }> = ({ text, onExpand }) => {
  const [expanded, setExpanded] = useState(false);
  if (!text) return null;
  const long = text.length > LONG_TEXT || text.split('\n').length > 7;
  return (
    <>
      <div className={`post-text${long && !expanded ? ' is-clamped' : ''}`}>{text}</div>
      {long && (
        <button type="button" className="link-btn post-more" onClick={() => { if (!expanded) onExpand?.(); setExpanded(v => !v); }} aria-expanded={expanded}>
          {expanded ? tr('Ver menos') : tr('Ver mais')}
        </button>
      )}
    </>
  );
};

// Botão de reação com contagem (Amém, Orar...)
const Toggle: React.FC<{ on: boolean; icon: IconName; label: string; count?: number; showLabel?: boolean; onToggle: () => void }> = ({ on, icon, label, count = 0, showLabel, onToggle }) => (
  <button type="button" className={`reaction-btn${on ? ' is-on' : ''}`} aria-pressed={on} aria-label={`${label}${count ? `, ${count}` : ''}`} title={label}
    onClick={e => {
      if (!on) { pop(e.currentTarget); burst(e.currentTarget, { count: 6 }); }
      onToggle();
    }}>
    <Icon name={icon} size={20} />
    {showLabel && <span aria-hidden="true">{label}</span>}
    {count > 0 && <span className="reaction-count" aria-hidden="true"><AnimatedNumber value={count} /></span>}
  </button>
);

const useReport = (type: Parameters<typeof sendReport>[0], id: string): MenuAction => {
  const [sent, setSent] = useState(false);
  return { label: sent ? tr('Denúncia enviada') : tr('Denunciar'), icon: 'flag', disabled: sent, onSelect: async () => setSent(await sendReport(type, id)) };
};

// Texto curto sobre uma cor (como os estados do WhatsApp); sub: segunda linha mais pequena
const TextCard: React.FC<{ color: string; text: string; sub?: string | null }> = ({ color, text, sub }) => (
  <div className="text-card" style={{ background: color }}>
    <p className={`text-card-main ${textSize(text)}`}>{text}</p>
    {sub && <p className="text-card-sub">{sub}</p>}
  </div>
);

/* ─── Publicação e doação ───────────────────────────────────── */
const REACTIONS: { type: keyof PostReactions; icon: IconName; label: string }[] = [
  { type: 'amen', icon: 'amen', label: tr('Curtir') },
  { type: 'praying', icon: 'praying', label: tr('Orando') },
  { type: 'heart', icon: 'heart', label: tr('Amor') },
  { type: 'fire', icon: 'fire', label: tr('Fogo') },
  { type: 'strong', icon: 'strong', label: tr('Forte') },
];

interface PostCardProps {
  post: Post;
  me: Me;
  onDonated: (postId: string, donated: boolean) => void;
  onComment: (id: string, content: string) => Promise<boolean>;
  onReact: (postId: string, type: keyof PostReactions, hasReacted: boolean) => void;
  onPin: (postId: string, isPinned: boolean) => void;
  onDelete: (postId: string) => void;
  onDeleteComment: (postId: string, commentId: string) => void;
  onOpenImage: (src: string) => void;
  // Página da publicação (aberta pelo aviso de marcação): os comentários já abertos
  openComments?: boolean;
  // Guardar (só no feed)
  saved?: boolean;
  onSave?: (postId: string) => void;
}

// Curtir é a reação principal; as outras abrem por cima ao pairar, ao manter o dedo ou com Tab
const ReactionBar: React.FC<{ mine: string[]; onReact: (type: keyof PostReactions, hasReacted: boolean) => void }> = ({ mine, onReact }) => {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const timer = useRef<number>(0);
  const longPress = useRef(false);
  useDismiss(open, () => setOpen(false), [wrap]);
  const liked = mine.includes('amen');

  const react = (type: keyof PostReactions, target: HTMLElement) => {
    const on = mine.includes(type);
    if (!on) { pop(target); burst(target, { count: 6 }); }
    onReact(type, on);
    setOpen(false);
  };

  return (
    <div ref={wrap} className={`like-wrap${open ? ' is-open' : ''}`}>
      <button type="button" className={`reaction-btn${liked ? ' is-on' : ''}`} aria-pressed={liked}
        onTouchStart={() => { longPress.current = false; timer.current = window.setTimeout(() => { longPress.current = true; setOpen(true); }, 450); }}
        onTouchMove={() => clearTimeout(timer.current)}
        onTouchEnd={e => { clearTimeout(timer.current); if (longPress.current) e.preventDefault(); }}
        onClick={e => react('amen', e.currentTarget)}>
        <Icon name="amen" size={22} /> {tr('Curtir')}
      </button>
      <div className="reaction-picker" role="group" aria-label={tr('Reações')}>
        {REACTIONS.map(r => (
          <button key={r.type} type="button" className={`reaction-pick${mine.includes(r.type) ? ' is-on' : ''}`} aria-pressed={mine.includes(r.type)}
            aria-label={r.label} title={r.label} onClick={e => react(r.type, e.currentTarget)}>
            <Icon name={r.icon} size={24} />
          </button>
        ))}
      </div>
    </div>
  );
};

/** As marcações do cartão, com "Tirar minha marcação" para quem foi marcado. */
const useTags = (initial: TagItem[] | undefined, me: Me) => {
  const [tags, setTags] = useState<TagItem[]>(initial || []);
  useEffect(() => { setTags(initial || []); }, [initial]);
  const mine = tags.find(t => t.userId === me.id);
  const untag: MenuAction | null = mine ? {
    label: tr('Tirar minha marcação'), icon: 'user', onSelect: async () => {
      try {
        await api.untag(mine.id);
        setTags(list => list.filter(t => t.id !== mine.id));
        UIkit.notification({ message: tr('Marcação tirada'), status: 'success', pos: 'top-right' });
      } catch (err: any) {
        UIkit.notification({ message: err.message || tr('Não foi possível tirar a marcação'), status: 'danger', pos: 'top-right' });
      }
    },
  } : null;
  return { tags, untag };
};

export const PostCard: React.FC<PostCardProps> = ({ post, me, onComment, onReact, onPin, onDelete, onDeleteComment, onDonated, onOpenImage, saved, onSave, openComments }) => {
  const [commentText, setCommentText] = useState('');
  const [sending, setSending] = useState(false);
  const [showComments, setShowComments] = useState(!!openComments);
  // Foto que já não existe no servidor: some, em vez de deixar uma caixa vazia
  const [imageFailed, setImageFailed] = useState(false);
  const commentInput = useRef<HTMLInputElement>(null);
  const [commentFocus, setCommentFocus] = useState(false);
  const focusComment = useRef(false);
  const report = useReport('post', post.id);
  const { tags, untag } = useTags(post.tags, me);
  const mentions = useMentions();

  const manager = isManager(me);
  const own = post.userId === me.id;
  const donation = post.type === 'donation';
  // Aviso de aniversário publicado pela plataforma
  const birthday = post.type === 'birthday';
  // Doação de outra comunidade: só para ver (pessoas de comunidades diferentes não conversam)
  const outside = donation && !!post.churchId && post.churchId !== me.churchId;
  const canPin = manager && !outside;
  const canDelete = own || (manager && (!outside || me.role === 'admin'));
  const canMarkDonated = donation && !outside && (own || manager);
  const mapUrl = post.latitude != null && post.longitude != null
    ? `https://www.google.com/maps/search/?api=1&query=${post.latitude},${post.longitude}`
    : null;
  const reactions = post.reactions ?? EMPTY_REACTIONS;
  const myReactions = post.myReactions ?? [];
  const commentsCount = post.comments.length;
  const reacted = REACTIONS.filter(r => reactions[r.type] > 0);

  // Partilha do sistema (telemóvel); sem ela, o texto vai para a área de transferência
  const share = async () => {
    const text = [postText(post)?.trim(), post.imageUrl].filter(Boolean).join('\n\n');
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        UIkit.notification({ message: tr('Texto copiado: é só colar onde quiser compartilhar'), status: 'success', pos: 'top-right' });
      }
    } catch { /* partilha cancelada */ }
  };
  // Texto curto sem foto (e que não seja doação): aparece sobre a cor escolhida
  const color = birthday ? backgroundColor('rosa', post.id)
    : !post.imageUrl && !donation && fitsColor(post.content) ? backgroundColor(post.background, post.id) : null;

  useEffect(() => {
    if (showComments && focusComment.current) {
      focusComment.current = false;
      commentInput.current?.focus();
    }
  }, [showComments]);

  const toggleComments = () => {
    focusComment.current = !showComments;
    setShowComments(v => !v);
  };

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = commentText.trim();
    if (!text || sending) return;
    setSending(true);
    // O texto só sai do campo se o comentário ficar gravado
    if (await onComment(post.id, mentions.encode(text))) { setCommentText(''); mentions.reset(); }
    setSending(false);
  };

  const actions: MenuAction[] = [];
  if (canPin) actions.push({ label: post.isPinned ? tr('Desafixar') : tr('Fixar no topo'), icon: post.isPinned ? 'unpin' : 'pin', onSelect: () => onPin(post.id, !!post.isPinned) });
  if (untag) actions.push(untag);
  if (!own) actions.push(report);
  if (canDelete) actions.push({ label: tr('Excluir publicação'), icon: 'trash', danger: true, onSelect: () => onDelete(post.id) });

  return (
    <article className="post" aria-labelledby={`post-${post.id}`}>
      <ItemHead
        id={`post-${post.id}`}
        person={post.userId ? { id: post.userId, name: post.userName, profileImage: post.userProfileImage } : null}
        sector={sectorOf(post.sector)}
        linkProfile={!outside}
        at={post.createdAt}
        label={isPinnedPost(post) ? { icon: 'pin', text: tr('Fixado') } : birthday ? { icon: 'cake', text: tr('Aniversário') }
          : donation ? { icon: 'gift', text: post.donatedAt ? tr('Já doado') : tr('Doação') } : undefined}
        extra={[outside && post.churchName]}
        actions={actions}
        menuLabel={tr('Opções da publicação')}
      />
      <TagLine tags={tags} />

      {color ? <TextCard color={color} text={postText(post).trim()} /> : <ItemText text={post.content} />}

      {post.imageUrl && !imageFailed && (
        <button type="button" className="post-media" onClick={() => onOpenImage(post.imageUrl!)} aria-label={tr('Ver a imagem em tamanho grande')}>
          <img src={post.imageUrl} alt="" loading="lazy" decoding="async" onError={() => setImageFailed(true)} />
        </button>
      )}

      {donation && (
        <div className="post-donation">
          <span className="post-donation-place">
            <Icon name="location" size={18} />
            <span>{trx('Buscar em {0}', <strong>{post.location}</strong>)}</span>
          </span>
          <span className="post-donation-actions">
            {mapUrl && <a href={mapUrl} target="_blank" rel="noreferrer" style={{ fontWeight: 600 }}>{tr('Ver no mapa')}</a>}
            {canMarkDonated && (
              <button type="button" className={`uk-button uk-button-small ${post.donatedAt ? 'uk-button-default' : 'uk-button-success'}`}
                onClick={() => onDonated(post.id, !post.donatedAt)}>
                {post.donatedAt ? tr('Voltar a disponível') : <><Icon name="check" size={16} /> {tr('Marcar como doado')}</>}
              </button>
            )}
          </span>
        </div>
      )}

      {outside ? (
        <p className="post-note">{tr('Doação de outra comunidade: pode ver e denunciar, mas não comentar.')}</p>
      ) : (
        <>
          {(reacted.length > 0 || commentsCount > 0) && (
            <div className="post-stats">
              {reacted.map(r => (
                <span key={r.type} className={`post-stat is-${r.type}`}>
                  <span className="post-stat-icon" aria-hidden="true"><Icon name={r.icon} size={r.type === 'amen' ? 11 : 17} strokeWidth={r.type === 'amen' ? 2.5 : 1.75} /></span>
                  <span className="visually-hidden">{r.label}:</span>
                  <AnimatedNumber value={reactions[r.type]} />
                </span>
              ))}
              {commentsCount > 0 && (
                <button type="button" className="post-stat is-comments" onClick={toggleComments} aria-label={tr('Ver {0}', plural(commentsCount, tr('comentário'), tr('comentários')))}>
                  <Icon name="comment" size={17} /> <AnimatedNumber value={commentsCount} />
                </button>
              )}
            </div>
          )}

          <div className="post-actions is-bar">
            <ReactionBar mine={myReactions} onReact={(type, on) => onReact(post.id, type, on)} />
            <button type="button" className={`reaction-btn${showComments ? ' is-on' : ''}`} onClick={toggleComments}
              aria-expanded={showComments} aria-controls={`comments-${post.id}`}>
              <Icon name="comment" size={22} /> {tr('Comentar')}
            </button>
            <button type="button" className="reaction-btn" onClick={share}><Icon name="share" size={22} /> {tr('Compartilhar')}</button>
            {onSave && (
              <button type="button" className={`reaction-btn post-save${saved ? ' is-on' : ''}`} aria-pressed={!!saved}
                aria-label={tr('Guardar publicação')} title={saved ? tr('Guardada') : tr('Guardar')} onClick={() => onSave(post.id)}>
                <Icon name="bookmark" size={22} />
              </button>
            )}
          </div>

          {showComments && (
            <section className="post-comments" id={`comments-${post.id}`} aria-label={tr('Comentários')}>
              {commentsCount > 0 && (
                <div className="comment-list list-enter">
                  {post.comments.map(comment => (
                    <div key={comment.id} className="comment">
                      <Avatar name={comment.userName} profileImage={comment.userProfileImage} size={32} />
                      <div className="comment-body">
                        <div className="comment-head">
                          <Link to={`/profile/${comment.userId}`} className="comment-author">{comment.userName}</Link>
                          <time className="comment-time" dateTime={comment.createdAt} title={fullDate(comment.createdAt)}>{timeAgo(comment.createdAt)}</time>
                        </div>
                        <p className="comment-text"><MentionText text={comment.content} /></p>
                      </div>
                      {(comment.userId === me.id || canPin) && (
                        <button type="button" className="action-btn" aria-label={tr('Excluir o comentário de {0}', comment.userName)} title={tr('Excluir comentário')}
                          onClick={() => onDeleteComment(post.id, comment.id)}>
                          <Icon name="trash" size={16} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <form className="comment-form" onSubmit={submitComment}>
                <Avatar name={me.name} profileImage={me.profileImage} size={32} />
                <div className="comment-form-field">
                  <MentionInput inputRef={commentInput} mentions={mentions} type="text" aria-label={tr('Escreva um comentário')} placeholder={tr('Escreva um comentário… (@ para marcar)')}
                    value={commentText} onChange={setCommentText}
                    onFocus={() => setCommentFocus(true)}
                    // Pausa curta: no telemóvel o toque num chip tira o foco antes do clique
                    onBlur={() => window.setTimeout(() => setCommentFocus(document.activeElement === commentInput.current), 200)} />
                  <button type="submit" className="action-btn comment-send" aria-label={tr('Enviar comentário')} disabled={!commentText.trim() || sending}>
                    <Icon name="send" size={18} />
                  </button>
                </div>
              </form>
              {commentFocus && (
                <Chips
                  className="comment-chips"
                  label={tr('Respostas rápidas')}
                  items={QUICK_COMMENTS.map(t => ({ key: t, label: t, text: t }))}
                  onPick={t => {
                    setCommentText(c => (c.trim() ? `${c.trim()} ${t}` : t));
                    commentInput.current?.focus();
                  }}
                />
              )}
            </section>
          )}
        </>
      )}
    </article>
  );
};

/* ─── Pedido de oração ──────────────────────────────────────── */
interface PrayerCardProps {
  prayer: Prayer;
  me: Me;
  onPray: (id: string, hasPrayed: boolean) => void;
  onAnswered: (id: string, origin?: DOMRect) => void;
  onDelete: (id: string) => void;
}

export const PrayerCard: React.FC<PrayerCardProps> = ({ prayer, me, onPray, onAnswered, onDelete }) => {
  const report = useReport('prayer_request', prayer.id);
  const article = useRef<HTMLElement>(null);
  const mine = !!prayer.isMine || prayer.userId === me.id;
  const canManage = mine || isManager(me);
  const actions: MenuAction[] = [];
  if (canManage && !prayer.isAnswered) actions.push({ label: tr('Marcar como respondido'), icon: 'check', onSelect: () => onAnswered(prayer.id, article.current?.getBoundingClientRect()) });
  if (!mine) actions.push(report);
  if (canManage) actions.push({ label: tr('Excluir pedido'), icon: 'trash', danger: true, onSelect: () => onDelete(prayer.id) });

  const names = prayer.prayingNames || [];
  // O pedido aparece sobre a cor; o texto longo fica por baixo, como texto normal
  const color = backgroundColor(prayer.background, prayer.id);
  const shortContent = prayer.content.trim().length <= 200;
  const praying = !names.length ? null
    : prayer.prayCount > 2 ? tr('{0} e mais {1} estão orando', names.slice(0, 2).join(', '), prayer.prayCount - 2)
      : prayer.prayCount === 1 ? tr('{0} está orando', names.slice(0, 2).join(', '))
        : names.length > 1 ? tr('{0}, {1} estão orando', names[0], names[1]) : tr('{0} estão orando', names[0]);

  return (
    <article ref={article} className="post" aria-labelledby={`prayer-${prayer.id}`}>
      <ItemHead
        id={`prayer-${prayer.id}`}
        person={prayer.userId ? { id: prayer.userId, name: mine ? me.name : prayer.authorName || tr('Membro'), profileImage: prayer.authorProfileImage } : null}
        anonymous={!!prayer.anonymous}
        linkProfile
        at={prayer.createdAt}
        label={{ icon: 'praying', text: prayer.isAnswered ? tr('Oração respondida') : tr('Pedido de oração') }}
        extra={prayer.anonymous && prayer.userId ? [<span className="anon-note"><Icon name="lock" size={13} /> {mine ? tr('Anônimo: só você e a liderança veem o nome') : tr('Anônimo: só a liderança vê o nome')}</span>] : []}
        actions={actions}
        menuLabel={tr('Opções do pedido')}
      />
      {color ? (
        <>
          <h3 className="visually-hidden">{prayer.title}</h3>
          <TextCard color={color} text={prayer.title} sub={shortContent ? prayer.content.trim() : null} />
          {!shortContent && <ItemText text={prayer.content} />}
        </>
      ) : (
        <>
          <h3 className="post-title">{prayer.title}</h3>
          <ItemText text={prayer.content} />
        </>
      )}
      {praying && <p className={`post-note${prayer.isAnswered ? '' : ' is-tight'}`}>{praying}</p>}
      {!prayer.isAnswered && (
        <div className="post-actions">
          <Toggle on={prayer.hasPrayed} icon="praying" label={prayer.hasPrayed ? tr('Orando') : tr('Orar')} count={prayer.prayCount} showLabel
            onToggle={() => onPray(prayer.id, prayer.hasPrayed)} />
        </div>
      )}
    </article>
  );
};

/* ─── Devocional ────────────────────────────────────────────── */
interface DevotionalCardProps {
  devotional: Devotional;
  me: Me;
  onLike: (id: string) => void;
  onRetire: (id: string) => void;
  // Abriu o texto todo ("Ver mais")
  onOpen?: (id: string) => void;
}

export const DevotionalCard: React.FC<DevotionalCardProps> = ({ devotional, me, onLike, onRetire, onOpen }) => (
  <article className="post" aria-labelledby={`devotional-${devotional.id}`}>
    <ItemHead
      id={`devotional-${devotional.id}`}
      person={devotional.user || null}
      linkProfile
      at={devotional.createdAt}
      label={{ icon: devotional.seal === 'vertice' ? 'sparkles' : 'book', text: devotional.seal === 'vertice' ? tr('Devocional do Vértice') : tr('Devocional de hoje') }}
      extra={[tr('{0} h restantes', devotional.hoursRemaining)]}
      actions={isManager(me) || devotional.user?.id === me.id ? [{ label: tr('Retirar do feed'), icon: 'close', onSelect: () => onRetire(devotional.id) }] : []}
      menuLabel={tr('Opções do devocional')}
    />
    <h3 className="post-title">{devotional.title}</h3>
    {devotional.verse && <p className="verse">{devotional.verse}</p>}
    <ItemText text={devotional.content} onExpand={() => onOpen?.(devotional.id)} />
    <div className="post-actions">
      <Toggle on={!!devotional.hasLiked} icon="heart" label={tr('Amém')} count={devotional.likeCount} showLabel onToggle={() => onLike(devotional.id)} />
    </div>
  </article>
);

/* ─── Vídeo ─────────────────────────────────────────────────── */
/* ─── Curtir, reagir e comentar um vídeo (como numa publicação) ─ */
const VideoEngagement: React.FC<{ video: Video; me: Me }> = ({ video, me }) => {
  const [reactions, setReactions] = useState<PostReactions>(video.reactions ?? EMPTY_REACTIONS);
  const [mine, setMine] = useState<string[]>(video.myReactions ?? []);
  const [comments, setComments] = useState(video.comments ?? []);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [focus, setFocus] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const mentions = useMentions();
  const manager = isManager(me);
  const reacted = REACTIONS.filter(r => reactions[r.type] > 0);
  const fail = (err: any, fallback: string) => UIkit.notification({ message: err?.message || fallback, status: 'danger', pos: 'top-right' });

  // Muda já no ecrã; se o servidor recusar, volta atrás
  const react = async (type: keyof PostReactions, on: boolean) => {
    const apply = (add: boolean) => {
      setReactions(r => ({ ...r, [type]: Math.max(0, r[type] + (add ? 1 : -1)) }));
      setMine(m => (add ? [...m, type] : m.filter(t => t !== type)));
    };
    apply(!on);
    try {
      if (on) await api.unreactVideo(video.id, type);
      else await api.reactToVideo(video.id, type);
    } catch (err) { apply(on); fail(err, tr('Não foi possível reagir')); }
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    try {
      const res = await api.commentVideo(video.id, mentions.encode(t));
      setComments(c => [...c, res.data]);
      setText('');
      mentions.reset();
    } catch (err) { fail(err, tr('Não foi possível comentar')); } finally { setSending(false); }
  };
  const remove = async (id: string) => {
    if (!confirm(tr('Excluir este comentário?'))) return;
    try {
      await api.deleteVideoComment(video.id, id);
      setComments(c => c.filter(x => x.id !== id));
    } catch (err) { fail(err, tr('Não foi possível excluir o comentário')); }
  };
  const toggle = () => {
    setOpen(o => !o);
    if (!open) window.setTimeout(() => input.current?.focus(), 50);
  };

  return (
    <>
      {(reacted.length > 0 || comments.length > 0) && (
        <div className="post-stats">
          {reacted.map(r => (
            <span key={r.type} className={`post-stat is-${r.type}`}>
              <span className="post-stat-icon" aria-hidden="true"><Icon name={r.icon} size={r.type === 'amen' ? 11 : 17} strokeWidth={r.type === 'amen' ? 2.5 : 1.75} /></span>
              <span className="visually-hidden">{r.label}:</span>
              <AnimatedNumber value={reactions[r.type]} />
            </span>
          ))}
          {comments.length > 0 && (
            <button type="button" className="post-stat is-comments" onClick={toggle} aria-label={tr('Ver {0}', plural(comments.length, tr('comentário'), tr('comentários')))}>
              <Icon name="comment" size={17} /> <AnimatedNumber value={comments.length} />
            </button>
          )}
        </div>
      )}
      <div className="post-actions is-bar">
        <ReactionBar mine={mine} onReact={react} />
        <button type="button" className={`reaction-btn${open ? ' is-on' : ''}`} onClick={toggle} aria-expanded={open} aria-controls={`vcomments-${video.id}`}>
          <Icon name="comment" size={22} /> {tr('Comentar')}
        </button>
      </div>
      {open && (
        <section className="post-comments" id={`vcomments-${video.id}`} aria-label={tr('Comentários')}>
          {comments.length > 0 && (
            <div className="comment-list list-enter">
              {comments.map(c => (
                <div key={c.id} className="comment">
                  <Avatar name={c.userName} profileImage={c.userProfileImage} size={32} />
                  <div className="comment-body">
                    <div className="comment-head">
                      <Link to={`/profile/${c.userId}`} className="comment-author">{c.userName}</Link>
                      <time className="comment-time" dateTime={c.createdAt} title={fullDate(c.createdAt)}>{timeAgo(c.createdAt)}</time>
                    </div>
                    <p className="comment-text"><MentionText text={c.content} /></p>
                  </div>
                  {(c.userId === me.id || manager) && (
                    <button type="button" className="action-btn" aria-label={tr('Excluir o comentário de {0}', c.userName)} title={tr('Excluir comentário')} onClick={() => remove(c.id)}>
                      <Icon name="trash" size={16} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          <form className="comment-form" onSubmit={send}>
            <Avatar name={me.name} profileImage={me.profileImage} size={32} />
            <div className="comment-form-field">
              <MentionInput inputRef={input} mentions={mentions} type="text" aria-label={tr('Escreva um comentário')} placeholder={tr('Escreva um comentário… (@ para marcar)')} maxLength={1000}
                value={text} onChange={setText} onFocus={() => setFocus(true)}
                onBlur={() => window.setTimeout(() => setFocus(document.activeElement === input.current), 200)} />
              <button type="submit" className="action-btn comment-send" aria-label={tr('Enviar comentário')} disabled={!text.trim() || sending}>
                <Icon name="send" size={18} />
              </button>
            </div>
          </form>
          {focus && (
            <Chips className="comment-chips" label={tr('Respostas rápidas')} items={QUICK_COMMENTS.map(t => ({ key: t, label: t, text: t }))}
              onPick={t => { setText(c => (c.trim() ? `${c.trim()} ${t}` : t)); input.current?.focus(); }} />
          )}
        </section>
      )}
    </>
  );
};

interface VideoCardProps {
  video: Video;
  me: Me;
  onReview: (video: Video, status: 'approved' | 'rejected') => void;
  onDelete: (video: Video) => void;
  // Fixar no topo e tirar (liderança da comunidade de quem postou)
  onPin?: (video: Video, pinned: boolean) => void;
  // No feed: atalho para a página com todos os vídeos
  linkAll?: boolean;
}

// Fixado no topo só vale na comunidade de quem postou
export const isPinnedVideo = (video: Video, me: Me) => !!video.pinnedAt && video.status === 'approved' && !!video.church && video.church.id === me.churchId;

export const VideoCard: React.FC<VideoCardProps> = ({ video, me, onReview, onDelete, onPin, linkAll }) => {
  const [playing, setPlaying] = useState(false);
  const report = useReport('video', video.id);
  const { tags, untag } = useTags(video.tags, me);
  const own = video.author?.id === me.id;
  const sameChurch = !!video.church && video.church.id === me.churchId;
  const leaderHere = isManager(me) && (sameChurch || me.role === 'admin');
  const canDelete = own || me.role === 'admin' || (me.role === 'leader' && sameChurch);
  const actions: MenuAction[] = [];
  const pinned = isPinnedVideo(video, me);
  const short = video.format === 'short';
  if (onPin && leaderHere && video.status === 'approved') {
    actions.push({ label: video.pinnedAt ? tr('Desafixar') : tr('Fixar no topo'), icon: video.pinnedAt ? 'unpin' : 'pin', onSelect: () => onPin(video, !video.pinnedAt) });
  }
  if (untag) actions.push(untag);
  if (video.status === 'approved' && !own) actions.push(report);
  if (canDelete) actions.push({ label: tr('Apagar vídeo'), icon: 'trash', danger: true, onSelect: () => onDelete(video) });
  const category = VIDEO_CATEGORIES[video.category] || tr('Vídeo');

  return (
    <article className="post" aria-labelledby={`video-${video.id}`}>
      <ItemHead
        id={`video-${video.id}`}
        person={video.author}
        linkProfile={sameChurch}
        at={video.createdAt}
        label={pinned ? { icon: 'pin', text: tr('Fixado · {0}', category) } : { icon: 'videos', text: short ? tr('{0} · Shorts', category) : category }}
        extra={[!sameChurch && video.church?.name]}
        actions={actions}
        menuLabel={tr('Opções do vídeo')}
      />
      <TagLine tags={tags} />
      <h3 className="post-title">{video.title}</h3>
      <ItemText text={video.description} />
      <div className={`post-video${short ? ' is-short' : ''}`}>
        {video.provider === 'upload' && video.fileUrl ? (
          <video src={video.fileUrl} poster={video.thumbnailUrl || undefined} controls playsInline preload="metadata"
            aria-label={video.title} />
        ) : playing ? (
          <iframe src={youtubeEmbed(video.sourceId)} title={video.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen; web-share"
            referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
        ) : (
          <button type="button" className="video-poster" onClick={() => setPlaying(true)} aria-label={tr('Ver o vídeo {0}', video.title)}>
            <img src={youtubeThumbnail(video.sourceId)} alt="" loading="lazy" decoding="async" />
            <span className="play-badge"><Icon name="play" size={26} strokeWidth={2} /></span>
          </button>
        )}
      </div>

      {video.status === 'pending' && leaderHere && !own && (
        <div className="post-approval" role="group" aria-label={tr('Aprovação do vídeo')}>
          <span>{tr('Aguarda sua aprovação para aparecer em todas as comunidades.')}</span>
          <span className="protection-row">
            <button type="button" className="uk-button uk-button-success uk-button-small" onClick={() => onReview(video, 'approved')}>
              <Icon name="check" size={16} /> {tr('Aprovar')}
            </button>
            <button type="button" className="uk-button uk-button-danger uk-button-small" onClick={() => onReview(video, 'rejected')}>{tr('Recusar')}</button>
          </span>
        </div>
      )}
      {video.status === 'pending' && own && <p className="post-note">{tr('Esperando a aprovação do líder. Por enquanto, só você e os líderes veem este vídeo.')}</p>}
      {video.status === 'rejected' && <p className="post-note">{video.reason ? tr('Recusado pelo líder: {0} Só você vê este aviso.', video.reason) : tr('Recusado pelo líder. Só você vê este aviso.')}</p>}
      {short && video.status === 'approved' && (
        <p className="video-all"><Link to={`/reels?v=${encodeURIComponent(video.id)}`}><Icon name="play-circle" size={16} /> {tr('Assistir em Reels')}</Link></p>
      )}
      {linkAll && video.status === 'approved' && (
        <p className="video-all"><Link to="/videos">{tr('Ver todos os vídeos')} <Icon name="chevron-right" size={16} /></Link></p>
      )}
      {video.status === 'approved' && !!me.churchId && <VideoEngagement video={video} me={me} />}
    </article>
  );
};

/* ─── Enquete ───────────────────────────────────────────────── */
interface PollCardProps {
  poll: Poll;
  me: Me;
  creator: Person | null;
  onVote: (pollId: string, optionId: string) => void;
  onDelete: (pollId: string) => void;
}

export const PollCard: React.FC<PollCardProps> = ({ poll, me, creator, onVote, onDelete }) => {
  // Depois de votar (ou com a enquete encerrada) mostram-se os resultados
  const showResults = poll.myVoteOptionId !== null || !!poll.isExpired;
  const canVote = !poll.isExpired;
  const canDelete = isManager(me) || poll.createdBy === me.id;

  const vote = (e: React.MouseEvent<HTMLButtonElement>, optionId: string) => {
    if (optionId === poll.myVoteOptionId) return;
    // O primeiro voto é celebrado; trocar de opção só dá o retorno do toque
    if (!poll.myVoteOptionId) burst(e.currentTarget, { count: 9, colors: ['--accent', '--success'], spread: 18 });
    onVote(poll.id, optionId);
  };

  return (
    <article className="post" aria-labelledby={`poll-${poll.id}`}>
      <ItemHead
        id={`poll-${poll.id}`}
        person={creator}
        linkProfile
        at={poll.createdAt}
        label={{ icon: 'poll', text: poll.isExpired ? tr('Enquete encerrada') : tr('Enquete') }}
        actions={canDelete ? [{ label: tr('Excluir enquete'), icon: 'trash', danger: true, onSelect: () => onDelete(poll.id) }] : []}
        menuLabel={tr('Opções da enquete')}
      />
      <h3 className="post-title">{poll.question}</h3>
      <div className="poll-options" style={{ padding: '12px 16px 0' }}>
        {poll.options.map(opt => (
          <button key={opt.id} type="button" className={`poll-option press${opt.hasVoted ? ' is-voted' : ''}`} disabled={!canVote}
            aria-pressed={opt.hasVoted} onClick={e => vote(e, opt.id)}>
            {showResults && <span className="poll-fill meter-fill" style={{ transform: `scaleX(${opt.percentage / 100})` }} />}
            <span className="poll-option-row">
              <span>{opt.text}</span>
              {showResults && <span className="poll-percent"><AnimatedNumber value={opt.percentage} />%</span>}
            </span>
          </button>
        ))}
      </div>
      <p className="poll-foot" style={{ padding: '0 16px 14px' }}>
        {plural(poll.totalVotes, tr('voto'), tr('votos'))}
        {!poll.isExpired && poll.expiresAt && tr(' · encerra em {0}', new Date(poll.expiresAt).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' }))}
        {poll.myVoteOptionId && !poll.isExpired && tr(' · toque em outra opção para mudar o voto')}
      </p>
    </article>
  );
};

/* ─── Encontro ──────────────────────────────────────────────── */
const RSVP_LABELS = { going: tr('Vou'), maybe: tr('Talvez'), not_going: tr('Não vou') } as const;

interface EventCardProps {
  event: EventItem;
  me: Me;
  creator: Person | null;
  onRsvp: (id: string, status: string) => void;
  onEdit: (event: EventItem) => void;
  onDelete: (id: string) => void;
}

export const EventCard: React.FC<EventCardProps> = ({ event, me, creator, onRsvp, onEdit, onDelete }) => {
  const past = new Date(event.startDate) < new Date();
  const canManage = event.createdBy === me.id || isManager(me);
  return (
    <article className="post" aria-labelledby={`event-${event.id}`}>
      <ItemHead
        id={`event-${event.id}-by`}
        person={creator}
        linkProfile
        at={event.createdAt}
        label={{ icon: 'calendar', text: past ? tr('Encontro que já aconteceu') : tr('Encontro') }}
        actions={canManage ? [
          { label: tr('Editar'), icon: 'pencil', onSelect: () => onEdit(event) },
          { label: tr('Excluir'), icon: 'trash', danger: true, onSelect: () => onDelete(event.id) },
        ] : []}
        menuLabel={tr('Opções do encontro')}
      />
      <div className="post-event">
        <DateChip date={event.startDate} />
        <div style={{ minWidth: 0 }}>
          <h3 id={`event-${event.id}`} className="event-title">{event.title}</h3>
          <div className="event-facts">
            <span><Icon name="clock" size={16} /> {dayLabel(event.startDate)}, {timeOnly(event.startDate)}{event.endDate ? ` – ${timeOnly(event.endDate)}` : ''}</span>
            {event.location && <span><Icon name="location" size={16} /> {event.location}</span>}
          </div>
        </div>
      </div>
      <ItemText text={event.description} />
      <div className="post-actions" style={{ justifyContent: 'space-between', gap: '10px', padding: '12px 16px 14px' }}>
        <span className="event-count">
          <strong><AnimatedNumber value={event.goingCount} /></strong> {event.goingCount === 1 ? tr('confirmado') : tr('confirmados')}
          {event.maybeCount > 0 && <> · <strong><AnimatedNumber value={event.maybeCount} /></strong> {tr('talvez')}</>}
        </span>
        {!past && (
          <div className="segmented" role="group" aria-label={tr('Presença em {0}', event.title)}>
            {(Object.keys(RSVP_LABELS) as (keyof typeof RSVP_LABELS)[]).map(s => {
              const isActive = event.myStatus === s;
              return (
                <button key={s} type="button" className="press" aria-pressed={isActive}
                  onClick={e => {
                    // Confirmar presença merece festa; "talvez"/"não vou" só o toque
                    if (!isActive && s === 'going') { pop(e.currentTarget, 1.12); burst(e.currentTarget, { count: 8, colors: ['--accent', '--success'] }); }
                    onRsvp(event.id, isActive ? 'none' : s);
                  }}>
                  {RSVP_LABELS[s]}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </article>
  );
};
