import React, { useEffect, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { HIGHLIGHT_COLORS, Highlight, HighlightCard } from '../../components/Ideas';
import PageHeader from '../../components/PageHeader';
import { tr } from '../../lib/i18n';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

/** Vértice: o post especial que fica no topo do feed por 3 dias (um de cada vez). */
const VerticeHighlight = () => {
  const { user } = useAuth();
  const [current, setCurrent] = useState<Highlight | null | undefined>(undefined);
  const [content, setContent] = useState('');
  const [color, setColor] = useState(HIGHLIGHT_COLORS[0].id);
  const [saving, setSaving] = useState(false);

  useEffect(() => { api.getVerticeHighlight().then(res => setCurrent(res.data || null)).catch(() => setCurrent(null)); }, []);

  const publish = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.createVerticeHighlight({ content: content.trim(), color });
      setCurrent({ ...res.data, author: { id: user!.id, name: user!.name } });
      setContent('');
      notify(res.message, 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível publicar'));
    } finally {
      setSaving(false);
    }
  };

  const end = async () => {
    if (!current || !confirm(tr('Tirar o post especial do topo do feed?'))) return;
    try {
      await api.endVerticeHighlight(current.id);
      setCurrent(null);
      notify(tr('Post especial tirado do topo'), 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível tirar'));
    }
  };

  const preview: Highlight = { id: 'previa', content: content.trim() || tr('O seu texto aparece assim, no topo do feed.'), color, expiresAt: '', createdAt: '', author: { id: user?.id || '', name: user?.name || tr('Vértice') } };

  return (
    <div>
      <PageHeader title={tr('Post especial')} subtitle={tr('Fica no topo do feed por 3 dias, com um visual diferente. Só um de cada vez.')} />
      {current === undefined ? (
        <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>
      ) : current ? (
        <>
          <h2 className="list-label">{tr('No ar agora')}</h2>
          <HighlightCard highlight={current} onEnd={end} />
          <p className="form-hint">{tr('Quando este sair do topo, você pode publicar outro.')}</p>
        </>
      ) : (
        <form onSubmit={publish}>
          <div className="card idea-form">
            <label className="form-label" htmlFor="hl-text">{tr('Texto')}</label>
            <textarea id="hl-text" className="form-input" rows={4} maxLength={400} required value={content}
              onChange={e => setContent(e.target.value)} placeholder={tr('Ex.: Sábado tem vigília às 20h! Traga um amigo.')} />
            <p className="form-label" style={{ marginTop: '12px' }}>{tr('Cor')}</p>
            <div className="hl-colors" role="radiogroup" aria-label={tr('Cor do post')}>
              {HIGHLIGHT_COLORS.map(c => (
                <button key={c.id} type="button" role="radio" aria-checked={color === c.id} aria-label={c.label} title={c.label}
                  className={`hl-swatch hl-${c.id}${color === c.id ? ' is-on' : ''}`} onClick={() => setColor(c.id)} />
              ))}
            </div>
          </div>
          <h2 className="list-label">{tr('Prévia')}</h2>
          <HighlightCard highlight={preview} preview />
          <div className="form-btn-row">
            <button type="submit" className="form-btn primary" disabled={saving || content.trim().length < 3}>{saving ? tr('Publicando…') : tr('Publicar no topo do feed')}</button>
          </div>
        </form>
      )}
    </div>
  );
};

export default VerticeHighlight;
