import React, { useEffect, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../../services/api';
import Icon from '../../components/Icon';
import Modal from '../../components/Modal';
import MoreMenu from '../../components/MoreMenu';
import PageHeader from '../../components/PageHeader';
import EmptyState from '../../components/EmptyState';
import CampaignBar, { Campaign } from '../../components/CampaignBar';
import { tr, trx } from '../../lib/i18n';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

interface Form { id?: string; title: string; goal: string; description: string; endsAt: string }
const EMPTY: Form = { title: '', goal: '', description: '', endsAt: '' };

/** Tesouraria: campanhas com meta. O termómetro aparece no botão Doar e na Comunidade e sobe com as entradas da campanha. */
const Campaigns = () => {
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [currency, setCurrency] = useState('USD');
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);

  const load = () =>
    api.getAllCampaigns()
      .then(res => { setCampaigns(res.data.campaigns || []); setCurrency(res.data.currency || 'USD'); })
      .catch(err => { setCampaigns([]); notify(err.message || tr('Não foi possível carregar as campanhas')); });
  useEffect(() => { void load(); }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const data = { title: form.title, goal: form.goal, description: form.description, endsAt: form.endsAt || undefined };
      if (form.id) await api.updateCampaign(form.id, data);
      else await api.createCampaign(data);
      notify(form.id ? tr('Campanha atualizada') : tr('Campanha criada: já aparece no botão Doar'), 'success');
      setForm(null);
      await load();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível guardar'));
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (c: Campaign) => {
    const closing = !c.closedAt;
    if (closing && !confirm(tr('Fechar "{0}"? Deixa de aparecer no botão Doar. O que já entrou continua nos lançamentos.', c.title))) return;
    try {
      await api.updateCampaign(c.id, { closed: closing });
      notify(closing ? tr('Campanha fechada') : tr('Campanha reaberta'), 'success');
      await load();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível mudar a campanha'));
    }
  };

  const open = (campaigns || []).filter(c => !c.closedAt);
  const closed = (campaigns || []).filter(c => c.closedAt);

  const list = (items: Campaign[]) => items.map(c => (
    <div key={c.id} className="campaign-row">
      <CampaignBar campaign={c} currency={currency} />
      <MoreMenu label={tr('Opções da campanha {0}', c.title)} actions={[
        ...(!c.closedAt ? [{ label: tr('Editar'), icon: 'pencil' as const, onSelect: () => setForm({ id: c.id, title: c.title, goal: (c.goalCents / 100).toFixed(2), description: c.description || '', endsAt: c.endsAt ? c.endsAt.slice(0, 10) : '' }) }] : []),
        { label: c.closedAt ? tr('Reabrir') : tr('Fechar campanha'), icon: c.closedAt ? 'unlock' as const : 'lock' as const, onSelect: () => void toggle(c) },
      ]} />
    </div>
  ));

  return (
    <div>
      <PageHeader title={tr('Campanhas')} subtitle={tr('Uma meta com termómetro (ex.: Congresso 2027). Sobe com cada entrada da campanha e com os “Já doei” confirmados.')}
        actions={<button type="button" className="uk-button uk-button-primary" onClick={() => setForm({ ...EMPTY })}><Icon name="plus" size={18} /> {tr('Nova campanha')}</button>} />

      {campaigns === null ? (
        <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>
      ) : campaigns.length === 0 ? (
        <div className="card"><EmptyState icon="award" title={tr('Ainda não há campanhas')} text={tr('Crie uma campanha com meta: os jovens veem a barra subir a cada oferta.')} /></div>
      ) : (
        <>
          <section className="section">
            <h2 className="list-label">{tr('Abertas · {0}', open.length)}</h2>
            <div className="card">{open.length ? list(open) : <p className="list-empty">{tr('Nenhuma campanha aberta.')}</p>}</div>
          </section>
          {closed.length > 0 && (
            <section className="section">
              <h2 className="list-label">{tr('Fechadas · {0}', closed.length)}</h2>
              <div className="card">{list(closed)}</div>
            </section>
          )}
        </>
      )}

      {form && (
        <Modal title={form.id ? tr('Editar campanha') : tr('Nova campanha')} onClose={() => setForm(null)} width={520} onSubmit={save}>
          <div className="form-grid">
            <div className="is-wide">
              <label className="form-label" htmlFor="camp-title">{tr('Nome')}</label>
              <input id="camp-title" className="form-input" maxLength={80} required data-autofocus placeholder={tr('Ex.: Congresso 2027')}
                value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} />
            </div>
            <div>
              <label className="form-label" htmlFor="camp-goal">{trx('Meta ({0})', currency)}</label>
              <input id="camp-goal" className="form-input" type="number" inputMode="decimal" min="1" step="0.01" required
                value={form.goal} onChange={e => setForm({ ...form, goal: e.target.value })} />
            </div>
            <div>
              <label className="form-label" htmlFor="camp-ends">{trx('Até {0}', <span className="faint" style={{ fontWeight: 400 }}>{tr('(opcional)')}</span>)}</label>
              <input id="camp-ends" className="form-input" type="date" value={form.endsAt} onChange={e => setForm({ ...form, endsAt: e.target.value })} />
            </div>
            <div className="is-wide">
              <label className="form-label" htmlFor="camp-desc">{trx('Para quê {0}', <span className="faint" style={{ fontWeight: 400 }}>{tr('(opcional)')}</span>)}</label>
              <input id="camp-desc" className="form-input" maxLength={500} placeholder={tr('Ex.: inscrições e transporte dos jovens para o congresso')}
                value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
            </div>
          </div>
          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={() => setForm(null)}>{tr('Cancelar')}</button>
            <button type="submit" className="form-btn primary" disabled={saving}>{saving ? tr('Guardando…') : form.id ? tr('Guardar') : tr('Criar campanha')}</button>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default Campaigns;
