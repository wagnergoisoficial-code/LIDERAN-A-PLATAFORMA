import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import UIkit from 'uikit';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Avatar from './Avatar';
import Icon from './Icon';
import Modal from './Modal';

/* ─── Tipos (o que o servidor devolve) ──────────────────────── */
interface Person { id: string; name: string; profileImage?: string | null }
export interface StoryItem {
  id: string; imageUrl: string | null; text: string | null; bg: string | null;
  createdAt: string; expiresAt: string; seen: boolean; views?: number;
}
export interface StoryGroup { author: Person; items: StoryItem[]; mine: boolean; allSeen: boolean }

const DURATION = 5000;
const MAX_TEXT = 200;
export const STORY_BG: Record<string, string> = {
  roxo: 'linear-gradient(160deg, #7c3aed, #db2777)',
  azul: 'linear-gradient(160deg, #2563eb, #06b6d4)',
  verde: 'linear-gradient(160deg, #15803d, #65a30d)',
  laranja: 'linear-gradient(160deg, #ea580c, #f59e0b)',
  preto: 'linear-gradient(160deg, #111827, #374151)',
};
const firstName = (name?: string) => (name || '').trim().split(/\s+/)[0] || '';
const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });
export const storyAgo = (iso: string, now = Date.now()) => {
  const min = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (min < 1) return 'agora';
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h`;
};
const firstUnseen = (g: StoryGroup) => Math.max(0, g.items.findIndex(i => !i.seen));

// A foto do celular fica leve antes de enviar (máx. 1600 px, JPEG): nada de "imagem muito grande"
const shrinkPhoto = (file: File): Promise<Blob> => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * k);
    canvas.height = Math.round(img.naturalHeight * k);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('foto'))), 'image/jpeg', 0.85);
  };
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('foto')); };
  img.src = url;
});

/* ─── Novo story: foto com legenda ou só texto ─────────────── */
export const StoryComposer: React.FC<{ onClose: () => void; onDone: () => void }> = ({ onClose, onDone }) => {
  const [mode, setMode] = useState<'escolher' | 'foto' | 'texto'>('escolher');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [text, setText] = useState('');
  const [bg, setBg] = useState('roxo');
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const pick = (f?: File | null) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return notify('Escolha uma foto');
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setMode('foto');
  };
  const publish = async () => {
    if (saving) return;
    if (mode === 'texto' && !text.trim()) return notify('Escreva alguma coisa');
    setSaving(true);
    try {
      let image: File | undefined;
      if (mode === 'foto' && file) {
        try {
          image = new File([await shrinkPhoto(file)], 'story.jpg', { type: 'image/jpeg' });
        } catch {
          notify('Não deu para abrir esta foto. Tente outra.');
          return;
        }
      }
      await api.createStory({ text: text.trim(), bg }, image);
      notify('Story publicado', 'success');
      onDone();
      onClose();
    } catch (err: any) {
      notify(err.message || 'Não foi possível publicar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Novo story" onClose={onClose} width={420}>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => pick(e.target.files?.[0])} />
      {mode === 'escolher' && (
        <div className="story-modes">
          <button type="button" className="story-mode" onClick={() => fileRef.current?.click()}>
            <Icon name="camera" size={26} /><span>Foto</span>
          </button>
          <button type="button" className="story-mode is-text" onClick={() => setMode('texto')}>
            <span className="story-mode-aa">Aa</span><span>Texto</span>
          </button>
        </div>
      )}
      {mode === 'foto' && (
        <>
          <div className="story-frame">
            <img src={preview} alt="Foto do story" />
            {text.trim() && <p className="story-caption">{text}</p>}
          </div>
          <label className="visually-hidden" htmlFor="story-caption">Legenda</label>
          <input id="story-caption" className="uk-input story-input" maxLength={MAX_TEXT} placeholder="Escreva uma legenda (opcional)" value={text} onChange={e => setText(e.target.value)} />
        </>
      )}
      {mode === 'texto' && (
        <>
          <div className="story-frame is-text" style={{ background: STORY_BG[bg] }}>
            <label className="visually-hidden" htmlFor="story-text">Texto do story</label>
            <textarea id="story-text" className="story-textarea" maxLength={MAX_TEXT} placeholder="Escreva aqui…" value={text} onChange={e => setText(e.target.value)} data-autofocus />
          </div>
          <div className="story-colors" role="radiogroup" aria-label="Cor do fundo">
            {Object.keys(STORY_BG).map(k => (
              <button key={k} type="button" role="radio" aria-checked={bg === k} aria-label={k} className={`story-color${bg === k ? ' is-on' : ''}`} style={{ background: STORY_BG[k] }} onClick={() => setBg(k)} />
            ))}
          </div>
        </>
      )}
      {mode !== 'escolher' && (
        <div className="story-actions">
          <button type="button" className="uk-button uk-button-primary" disabled={saving} onClick={publish}>{saving ? 'Publicando…' : 'Publicar'}</button>
          <button type="button" className="uk-button uk-button-default" onClick={() => (mode === 'foto' ? fileRef.current?.click() : setMode('escolher'))}>
            {mode === 'foto' ? 'Trocar foto' : 'Voltar'}
          </button>
        </div>
      )}
      <p className="muted" style={{ fontSize: '13px', marginBottom: 0 }}>Some sozinho em 24 horas. Você vê quem viu.</p>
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
  const [sheet, setSheet] = useState<'none' | 'views' | 'delete'>('none');
  const [viewers, setViewers] = useState<(Person & { viewedAt: string })[] | null>(null);
  const [, force] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);
  const group = groups[gi];
  const item = group?.items[ii];
  const leader = user?.role === 'leader' || user?.role === 'admin';
  const paused = sheet !== 'none' || !loaded;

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
    const t = setInterval(() => setProgress(p => p + 100 / DURATION), 100);
    return () => clearInterval(t);
  }, [paused, item?.id]);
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
    try { setViewers((await api.getStoryViews(item.id)).data || []); } catch (err: any) { notify(err.message || 'Não foi possível carregar'); setSheet('none'); }
  };
  const remove = async () => {
    try {
      await api.deleteStory(item.id);
      notify('Story apagado', 'success');
      group.items.splice(ii, 1);
      // Acabaram os stories desta pessoa: fecha (não pula para os de outra pessoa)
      if (!group.items.length) { onClose(); return; }
      setIi(Math.min(ii, group.items.length - 1));
      setSheet('none');
      force(n => n + 1);
    } catch (err: any) {
      notify(err.message || 'Não foi possível apagar');
    }
  };
  const tap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (sheet !== 'none') { setSheet('none'); return; }
    const box = e.currentTarget.getBoundingClientRect();
    if (e.clientX - box.left < box.width / 3) prev(); else next();
  };

  if (!group || !item) return null;
  return createPortal(
    <div className="story-viewer" role="dialog" aria-modal="true" aria-label={`Stories de ${group.author.name}`}>
      <div className="story-stage">
        <div className="story-bars" aria-hidden="true">
          {group.items.map((s, k) => (
            <span key={s.id}><i style={{ width: `${k < ii ? 100 : k === ii ? Math.min(100, progress * 100) : 0}%` }} /></span>
          ))}
        </div>
        <div className="story-top">
          <Avatar name={group.author.name} profileImage={group.author.profileImage} size={34} />
          <span className="story-who"><strong>{group.mine ? 'Seu story' : group.author.name}</strong><span>{storyAgo(item.createdAt)}</span></span>
          <button ref={closeRef} type="button" className="story-icon-btn" aria-label="Fechar" onClick={onClose}><Icon name="close" size={24} /></button>
        </div>
        <div className="story-body" onClick={tap} style={item.imageUrl ? undefined : { background: STORY_BG[item.bg || 'roxo'] }}>
          {item.imageUrl ? (
            <>
              <img src={item.imageUrl} alt={item.text || `Story de ${group.author.name}`} onLoad={() => setLoaded(true)} onError={() => setLoaded(true)} />
              {item.text && <p className="story-caption">{item.text}</p>}
            </>
          ) : <p className="story-bigtext">{item.text}</p>}
        </div>
        {(group.mine || leader) && (
          <div className="story-bottom">
            {group.mine && (
              <button type="button" className="story-pill" onClick={openViews}>
                <Icon name="users" size={18} /> Visto por {item.views ?? 0}
              </button>
            )}
            <button type="button" className="story-icon-btn" aria-label="Apagar story" onClick={() => setSheet('delete')}><Icon name="trash" size={20} /></button>
          </div>
        )}
        {sheet === 'views' && (
          <div className="story-sheet" role="region" aria-label="Quem viu">
            <div className="story-sheet-head"><strong>Visto por {viewers?.length ?? item.views ?? 0}</strong><button type="button" className="story-icon-btn is-dark" aria-label="Fechar lista" onClick={() => setSheet('none')}><Icon name="close" size={20} /></button></div>
            {viewers === null ? <span uk-spinner="ratio: 0.7"></span> : viewers.length === 0 ? <p className="muted" style={{ margin: 0 }}>Ninguém viu ainda.</p> : (
              <ul className="story-viewers">
                {viewers.map(v => (
                  <li key={v.id}><Avatar name={v.name} profileImage={v.profileImage} size={32} /><span>{v.name}</span><span className="muted">{storyAgo(v.viewedAt)}</span></li>
                ))}
              </ul>
            )}
          </div>
        )}
        {sheet === 'delete' && (
          <div className="story-sheet" role="alertdialog" aria-label="Apagar story">
            <p style={{ marginTop: 0 }}>{group.mine ? 'Apagar este story?' : `Apagar o story de ${firstName(group.author.name)}?`} Some para todo mundo.</p>
            <div className="story-actions">
              <button type="button" className="uk-button uk-button-danger" onClick={remove}>Apagar</button>
              <button type="button" className="uk-button uk-button-default" onClick={() => setSheet('none')}>Cancelar</button>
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
    return () => clearInterval(t);
  }, [load]);
  if (!user || groups === null) return null;
  const mine = groups.find(g => g.mine);
  const others = groups.filter(g => !g.mine);
  const ordered = mine ? [mine, ...others] : others;
  const watch = (g: StoryGroup) => setOpen({ list: ordered.map(x => ({ ...x, items: [...x.items] })), start: ordered.indexOf(g) });

  return (
    <section className="stories-bar" aria-label="Stories">
      <div className="stories-scroll">
        <div className="story-bubble is-me">
          <button type="button" className={`story-ring${mine ? ' is-mine' : ' is-empty'}`} aria-label={mine ? 'Ver seu story' : 'Criar story'} onClick={() => (mine ? watch(mine) : setComposing(true))}>
            <Avatar name={user.name} profileImage={user.profileImage} size={58} />
          </button>
          <button type="button" className="story-add" aria-label="Novo story" onClick={() => setComposing(true)}><Icon name="plus" size={14} /></button>
          <span className="story-name">Seu story</span>
        </div>
        {others.map(g => (
          <button key={g.author.id} type="button" className="story-bubble" onClick={() => watch(g)} aria-label={`Story de ${g.author.name}${g.allSeen ? '' : ', novo'}`}>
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
