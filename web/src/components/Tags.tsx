import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api';
import Avatar from './Avatar';
import Icon from './Icon';
import Modal from './Modal';
import { MENTION, encodeMentions, fold } from '../lib/mentions';
import { tr, trx } from '../lib/i18n';

// Marcar pessoas (publicação, vídeo, story) e @menções nos comentários. Só gente da comunidade.
export interface TagPerson { id: string; name: string; profileImage?: string | null; congregation?: string | null }
export interface TagItem { id: string; userId: string; name: string }
export const MAX_TAGS = 10;

// A lista de quem dá para marcar vem uma vez e fica guardada
let peopleCache: Promise<TagPerson[]> | null = null;
export const loadPeople = () => {
  if (!peopleCache) {
    peopleCache = api.getTagPeople().then((r: any) => (Array.isArray(r.data) ? r.data : [])).catch(() => { peopleCache = null; return []; });
  }
  return peopleCache;
};
export const usePeople = (enabled = true) => {
  const [people, setPeople] = useState<TagPerson[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    loadPeople().then(list => { if (alive) setPeople(list); });
    return () => { alive = false; };
  }, [enabled]);
  return people;
};
const filterPeople = (people: TagPerson[], q: string) => {
  const term = fold(q.trim());
  return term ? people.filter(p => fold(p.name).includes(term)) : people;
};

/* ─── Texto do comentário com as menções em link ───────────── */
export const MentionText: React.FC<{ text: string; onOpen?: () => void }> = ({ text, onOpen }) => {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of String(text || '').matchAll(MENTION)) {
    const at = m.index ?? 0;
    if (at > last) parts.push(text.slice(last, at));
    parts.push(<Link key={at} to={`/profile/${m[2]}`} className="mention" onClick={e => { e.stopPropagation(); onOpen?.(); }}>@{m[1]}</Link>);
    last = at + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
};

/* ─── Campo de comentário com @ e sugestões ─────────────────── */
export const useMentions = () => {
  const picked = useRef(new Map<string, string>());
  return useMemo(() => ({
    add: (p: TagPerson) => { picked.current.set(p.name, p.id); },
    encode: (text: string) => encodeMentions(text, picked.current),
    reset: () => picked.current.clear(),
  }), []);
};
export type Mentions = ReturnType<typeof useMentions>;

// O "@algo" que está sendo digitado antes do cursor
const typing = (text: string, caret: number) => {
  const m = text.slice(0, caret).match(/(?:^|\s)@([^\s@][^@\n]{0,30})?$/);
  return m ? { query: m[1] || '', start: caret - (m[1] || '').length - 1 } : null;
};

type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>;
export const MentionInput: React.FC<InputProps & {
  value: string; onChange: (v: string) => void; mentions: Mentions; inputRef?: React.RefObject<HTMLInputElement>; dark?: boolean;
}> = ({ value, onChange, mentions, inputRef, dark, ...rest }) => {
  const own = useRef<HTMLInputElement>(null);
  const ref = inputRef || own;
  const [at, setAt] = useState<{ query: string; start: number } | null>(null);
  const people = usePeople(!!at);
  const list = at && people ? filterPeople(people, at.query).slice(0, 6) : [];
  const show = !!at && list.length > 0;

  const check = () => {
    const el = ref.current;
    if (!el) return;
    setAt(typing(el.value, el.selectionStart ?? el.value.length));
  };
  const pick = (p: TagPerson) => {
    const el = ref.current;
    if (!el || !at) return;
    const caret = el.selectionStart ?? value.length;
    const next = `${value.slice(0, at.start)}@${p.name} ${value.slice(caret)}`;
    mentions.add(p);
    onChange(next);
    setAt(null);
    const pos = at.start + p.name.length + 2;
    window.setTimeout(() => { el.focus(); el.setSelectionRange(pos, pos); }, 0);
  };

  return (
    <span className={`mention-field${dark ? ' is-dark' : ''}`}>
      <input ref={ref} {...rest} value={value} autoComplete="off"
        onChange={e => { onChange(e.target.value); window.setTimeout(check, 0); }}
        onKeyUp={check} onClick={check}
        onBlur={e => { rest.onBlur?.(e); window.setTimeout(() => setAt(null), 200); }} />
      {show && (
        <ul className="mention-list" role="listbox" aria-label={tr('Marcar alguém')}>
          {list.map(p => (
            <li key={p.id}>
              <button type="button" role="option" aria-selected={false} onMouseDown={e => e.preventDefault()} onClick={() => pick(p)}>
                <Avatar name={p.name} profileImage={p.profileImage} size={28} />
                <span><strong>{p.name}</strong>{p.congregation && <span className="mention-meta">{p.congregation}</span>}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </span>
  );
};

/* ─── Escolher quem marcar ─────────────────────────────────── */
export const TagPicker: React.FC<{ value: TagPerson[]; onChange: (v: TagPerson[]) => void; onClose: () => void }> = ({ value, onChange, onClose }) => {
  const people = usePeople();
  const [q, setQ] = useState('');
  const [chosen, setChosen] = useState<TagPerson[]>(value);
  const ids = chosen.map(p => p.id);
  const full = chosen.length >= MAX_TAGS;
  const toggle = (p: TagPerson) => setChosen(c => (c.some(x => x.id === p.id) ? c.filter(x => x.id !== p.id) : c.length >= MAX_TAGS ? c : [...c, p]));
  const list = people ? filterPeople(people, q) : null;

  return (
    <Modal title={tr('Marcar pessoas')} onClose={onClose} width={440}
      footer={<button type="button" className="uk-button uk-button-primary" onClick={() => { onChange(chosen); onClose(); }}>
        {chosen.length ? tr('Pronto · {0} {1}', chosen.length, chosen.length === 1 ? tr('pessoa') : tr('pessoas')) : tr('Pronto')}
      </button>}>
      <label className="visually-hidden" htmlFor="tag-search">{tr('Procurar pessoa')}</label>
      <input id="tag-search" className="uk-input tag-search" placeholder={tr('Procurar pelo nome…')} value={q} onChange={e => setQ(e.target.value)} data-autofocus />
      {chosen.length > 0 && (
        <div className="tag-chips">
          {chosen.map(p => (
            <button key={p.id} type="button" className="tag-chip" onClick={() => toggle(p)} aria-label={tr('Tirar {0}', p.name)}>{p.name} <Icon name="close" size={14} /></button>
          ))}
        </div>
      )}
      {full && <p className="form-hint">{trx('Dá para marcar até {0} pessoas.', MAX_TAGS)}</p>}
      {list === null ? <div className="loading-block"><span uk-spinner="ratio: 0.7"></span></div> : list.length === 0 ? (
        <p className="muted">{tr('Ninguém com esse nome na comunidade.')}</p>
      ) : (
        <ul className="tag-people">
          {list.map(p => {
            const on = ids.includes(p.id);
            return (
              <li key={p.id}>
                <button type="button" className={`tag-person${on ? ' is-on' : ''}`} aria-pressed={on} disabled={!on && full} onClick={() => toggle(p)}>
                  <Avatar name={p.name} profileImage={p.profileImage} size={38} />
                  <span className="tag-person-name"><strong>{p.name}</strong>{p.congregation && <span className="mention-meta">{p.congregation}</span>}</span>
                  <span className="tag-check" aria-hidden="true">{on && <Icon name="check" size={16} />}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
};

/** No formulário: o botão "Marcar pessoas" e quem já foi escolhido. */
export const TagField: React.FC<{ value: TagPerson[]; onChange: (v: TagPerson[]) => void; dark?: boolean }> = ({ value, onChange, dark }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className={`tag-field${dark ? ' is-dark' : ''}`}>
      <button type="button" className="tag-field-btn" onClick={() => setOpen(true)}>
        <Icon name="user-plus" size={18} /> {value.length ? tr('Marcados') : tr('Marcar pessoas')}
      </button>
      {value.map(p => (
        <button key={p.id} type="button" className="tag-chip" onClick={() => onChange(value.filter(x => x.id !== p.id))} aria-label={tr('Tirar {0}', p.name)}>
          {p.name} <Icon name="close" size={14} />
        </button>
      ))}
      {open && <TagPicker value={value} onChange={onChange} onClose={() => setOpen(false)} />}
    </div>
  );
};

/** Na publicação, no vídeo e no story: "com Ana, Bia e mais 2". */
export const TagLine: React.FC<{ tags?: TagItem[]; className?: string; onOpen?: () => void }> = ({ tags, className = '', onOpen }) => {
  const [all, setAll] = useState(false);
  if (!tags?.length) return null;
  const shown = all || tags.length <= 3 ? tags : tags.slice(0, 2);
  const rest = tags.length - shown.length;
  return (
    <p className={`tag-line ${className}`}>
      <Icon name="user-plus" size={15} /> {tr('com')}{' '}
      {shown.map((t, i) => (
        <React.Fragment key={t.id}>
          {i > 0 && (i === shown.length - 1 && !rest ? tr(' e ') : ', ')}
          <Link to={`/profile/${t.userId}`} onClick={e => { e.stopPropagation(); onOpen?.(); }}>{t.name}</Link>
        </React.Fragment>
      ))}
      {rest > 0 && trx(' e {0}', <button type="button" className="link-btn" onClick={e => { e.stopPropagation(); setAll(true); }}>{tr('mais {0}', rest)}</button>)}
    </p>
  );
};

/* ─── Perfil: as fotos e os vídeos em que a pessoa foi marcada ─ */
interface ProfileTag { id: string; kind: 'post' | 'video'; refId: string; imageUrl: string | null; text: string; short?: boolean; createdAt: string }
export const ProfileTags: React.FC<{ userId: string; own: boolean }> = ({ userId, own }) => {
  const [items, setItems] = useState<ProfileTag[] | null>(null);
  useEffect(() => {
    let alive = true;
    setItems(null);
    api.getUserTags(userId).then((r: any) => { if (alive) setItems(Array.isArray(r.data) ? r.data : []); }).catch(() => { if (alive) setItems([]); });
    return () => { alive = false; };
  }, [userId]);
  if (!items || (!items.length && !own)) return null;
  const href = (t: ProfileTag) => (t.kind === 'post' ? `/post/${t.refId}` : t.short ? `/reels?v=${encodeURIComponent(t.refId)}` : `/videos?v=${encodeURIComponent(t.refId)}`);
  return (
    <section className="section" aria-labelledby="tags-title">
      <h2 id="tags-title" className="list-label">{tr('Marcações · {0}', items.length)}</h2>
      {items.length === 0 ? (
        <div className="card"><p className="muted" style={{ margin: 0 }}>{tr('Quando alguém marcar você numa foto ou num vídeo, aparece aqui.')}</p></div>
      ) : (
        <ul className="tag-grid">
          {items.map(t => (
            <li key={t.id}>
              <Link to={href(t)} className="tag-tile" aria-label={t.kind === 'video' ? tr('Vídeo: {0}', t.text) : t.text || tr('Publicação')}>
                {t.imageUrl ? <img src={t.imageUrl} alt="" loading="lazy" decoding="async" /> : <span className="tag-tile-text">{t.text}</span>}
                {t.kind === 'video' && <span className="tag-tile-badge"><Icon name="play" size={14} /></span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
