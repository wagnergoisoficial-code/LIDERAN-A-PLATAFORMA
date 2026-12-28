import React, { useEffect, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../../services/api';
import { Idea, IdeasList } from '../../components/Ideas';
import PageHeader from '../../components/PageHeader';
import EmptyState from '../../components/EmptyState';
import { tr, trx } from '../../lib/i18n';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

/** Vértice: publicar uma ideia (todos os jovens votam 7 dias) e acompanhar as respostas da liderança. */
const VerticeIdeas = () => {
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { api.getIdeas().then(res => setIdeas(res.data || [])).catch(() => setIdeas([])); }, []);

  const publish = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.createIdea({ title: title.trim(), description: description.trim() || undefined });
      setIdeas(list => [res.data, ...(list || [])]);
      setTitle('');
      setDescription('');
      notify(res.message, 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível publicar'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader title={tr('Ideias')} subtitle={tr('Todos os jovens votam Sim ou Não durante 7 dias, em segredo. Depois a liderança responde.')} />
      <form className="card idea-form" onSubmit={publish}>
        <label className="form-label" htmlFor="idea-title">{tr('A ideia')}</label>
        <input id="idea-title" className="form-input" required minLength={5} maxLength={100} value={title}
          onChange={e => setTitle(e.target.value)} placeholder={tr('Ex.: Culto ao ar livre no parque em julho')} />
        <label className="form-label" htmlFor="idea-text" style={{ marginTop: '12px' }}>{trx('Explique em poucas linhas {0}', <span className="faint" style={{ fontWeight: 400 }}>{tr('(opcional)')}</span>)}</label>
        <textarea id="idea-text" className="form-input" rows={3} maxLength={1000} value={description}
          onChange={e => setDescription(e.target.value)} placeholder={tr('Por que é bom? O que precisa?')} />
        <div className="form-btn-row">
          <span className="form-hint" style={{ marginRight: 'auto' }}>{tr('Cada pessoa pode ter até 3 ideias em votação.')}</span>
          <button type="submit" className="form-btn primary" disabled={saving || title.trim().length < 5}>{saving ? tr('Publicando…') : tr('Publicar ideia')}</button>
        </div>
      </form>
      <h2 className="list-label" style={{ marginTop: '24px' }}>{tr('Ideias da comunidade')}</h2>
      <IdeasList ideas={ideas} setIdeas={setIdeas}
        empty={<div className="card"><EmptyState icon="sparkles" title={tr('Ainda não há ideias')} text={tr('Publique a primeira: ela aparece no feed para todos votarem.')} /></div>} />
    </div>
  );
};

export default VerticeIdeas;
