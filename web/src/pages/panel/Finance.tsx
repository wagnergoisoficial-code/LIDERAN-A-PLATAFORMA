import React, { useCallback, useEffect, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../../services/api';
import { loadDonations } from '../../lib/donations';
import { money as formatMoney } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';
import Icon from '../../components/Icon';
import Modal from '../../components/Modal';
import MoreMenu from '../../components/MoreMenu';
import PageHeader from '../../components/PageHeader';
import EmptyState from '../../components/EmptyState';
import { tr, trx, trData, trKey, lang, LOCALE } from '../../lib/i18n';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

// A categoria fica gravada em português; cada pessoa vê estas no seu idioma (as que alguém escreveu ficam iguais)
const CATEGORIES: string[] = [trKey('Oferta'), trKey('Contribuição'), trKey('Campanha'), trKey('Evento'), trKey('Material'), trKey('Transporte'), trKey('Alimentação'), trKey('Outro')];
const shownCategory = (category: string) => (CATEGORIES.includes(category) ? trData(category) : category);
const storedCategory = (shown: string) => CATEGORIES.find(c => trData(c) === shown.trim()) || shown;
// O "Já doei" confirmado grava esta descrição, com a mensagem da pessoa a seguir
const CLAIM_NOTE = trKey('Doação avisada pelo app');
const shownDescription = (text?: string | null) =>
  (text === CLAIM_NOTE || text?.startsWith(`${CLAIM_NOTE}: `) ? trData(CLAIM_NOTE) + text.slice(CLAIM_NOTE.length) : text || '');
// As datas dos lançamentos são dias (sem hora): lêem-se em UTC para não mudarem de dia
const dateOnly = (iso: string) => new Date(iso).toLocaleDateString(LOCALE, { timeZone: 'UTC' });
const thisMonth = () => new Date().toISOString().slice(0, 7);
const today = () => new Date().toLocaleDateString('en-CA');

interface Entry { id: string; kind: 'entrada' | 'saida'; category: string; amountCents: number; date: string; description?: string | null; memberId?: string | null; campaignId?: string | null; createdById: string }

const EMPTY = { kind: 'entrada', category: shownCategory(CATEGORIES[0]), amount: '', date: '', memberId: '', description: '', campaignId: '' };

/** Tesouraria: lançamentos do mês, saldo e exportação. Os jovens não veem nada disto. */
const Finance = () => {
  const { user } = useAuth();
  const [month, setMonth] = useState(thisMonth);
  const [data, setData] = useState<{ entries: Entry[]; balanceCents: number } | null>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [campaigns, setCampaigns] = useState<{ id: string; title: string; closedAt?: string | null }[]>([]);
  const [form, setForm] = useState<typeof EMPTY | null>(null);
  const [saving, setSaving] = useState(false);
  // A moeda é a das Doações (Painel → Tesouraria → Doações)
  const [currency, setCurrency] = useState('USD');
  const money = (cents: number) => formatMoney(cents / 100, currency);

  const load = useCallback(() => {
    api.getFinance(month).then(res => setData(res.data)).catch((err: any) => { setData({ entries: [], balanceCents: 0 }); notify(err.message || tr('Não foi possível carregar os lançamentos')); });
  }, [month]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadDonations().then(config => setCurrency(config.currency)); }, []);
  useEffect(() => {
    api.getChurchMembers(user!.churchId!).then(res => setMembers(res.data || [])).catch(() => setMembers([]));
    api.getAllCampaigns().then(res => setCampaigns(res.data.campaigns || [])).catch(() => setCampaigns([]));
  }, [user]);
  const campaignTitle = (id?: string | null) => (id ? campaigns.find(c => c.id === id)?.title || '' : '');

  const nameOf = (id?: string | null) => (id ? members.find(m => m.id === id)?.name || tr('Ex-membro') : '');
  const set = (key: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm(f => f && { ...f, [key]: e.target.value });

  const entries = data?.entries || [];
  const sum = (kind: string) => entries.filter(e => e.kind === kind).reduce((total, e) => total + e.amountCents, 0);
  const income = sum('entrada');
  const expense = sum('saida');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const res = await api.createFinance({ ...form, category: storedCategory(form.category), memberId: form.memberId || null, campaignId: form.kind === 'entrada' ? form.campaignId || null : null });
      setForm(null);
      notify(res.message, 'success');
      load();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível registrar'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (entry: Entry) => {
    if (!confirm(tr('Apagar o lançamento "{0}" de {1}?', shownCategory(entry.category), money(entry.amountCents)))) return;
    try {
      await api.deleteFinance(entry.id);
      notify(tr('Lançamento apagado'), 'success');
      load();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível apagar'));
    }
  };

  // CSV com BOM, para abrir certo no Excel: ";" e vírgula decimal em português, "," e ponto em inglês
  const exportCsv = () => {
    const cell = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const rows = [[tr('Data'), tr('Tipo'), tr('Categoria'), tr('Descrição'), tr('Membro'), tr('Valor')],
      ...entries.map(e => [dateOnly(e.date), e.kind === 'entrada' ? tr('Entrada') : tr('Saída'), shownCategory(e.category), shownDescription(e.description), nameOf(e.memberId),
        ((e.kind === 'saida' ? -e.amountCents : e.amountCents) / 100).toFixed(2).replace('.', lang === 'en' ? '.' : ',')])];
    const blob = new Blob(['﻿' + rows.map(r => r.map(cell).join(lang === 'en' ? ',' : ';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = tr('tesouraria-{0}.csv', month);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  };

  return (
    <div>
      <PageHeader title={tr('Tesouraria')} subtitle={tr('Entradas e saídas da comunidade. Só a tesouraria e a liderança têm acesso.')}
        actions={<button type="button" className="uk-button uk-button-primary" onClick={() => setForm({ ...EMPTY, date: today() })}><Icon name="plus" size={18} /> {tr('Novo lançamento')}</button>} />

      <div className="card stat-grid" style={{ marginBottom: '24px' }}>
        <div className="stat"><div className="stat-label">{tr('Saldo atual')}</div><div className="stat-value">{data ? money(data.balanceCents) : '—'}</div><div className="stat-sub">{tr('Todos os lançamentos')}</div></div>
        <div className="stat"><div className="stat-label">{tr('Entradas no mês')}</div><div className="stat-value">{money(income)}</div></div>
        <div className="stat"><div className="stat-label">{tr('Saídas no mês')}</div><div className="stat-value">{money(expense)}</div><div className="stat-sub">{tr('Resultado: {0}##caixa', money(income - expense))}</div></div>
      </div>

      <div className="section-head" style={{ marginBottom: '10px' }}>
        <h2 className="list-label">{tr('Lançamentos{0}', entries.length ? ` · ${entries.length}` : '')}</h2>
        <span style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
          <input className="form-input" type="month" aria-label={tr('Mês')} value={month} max={thisMonth()} onChange={e => e.target.value && setMonth(e.target.value)} style={{ width: 'auto' }} />
          <button type="button" className="uk-button uk-button-default" onClick={exportCsv} disabled={!entries.length}><Icon name="download" size={16} /> {tr('Exportar CSV')}</button>
        </span>
      </div>

      {data === null ? (
        <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>
      ) : entries.length === 0 ? (
        <div className="card"><EmptyState icon="wallet" title={tr('Nenhum lançamento neste mês')} text={tr('Registre ofertas, contribuições e despesas em "Novo lançamento".')} /></div>
      ) : (
        <div className="card table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{tr('Data')}</th><th scope="col">{tr('Lançamento')}</th><th scope="col">{tr('Membro')}</th>
                <th scope="col" style={{ textAlign: 'right' }}>{tr('Valor')}</th><th scope="col"><span className="visually-hidden">{tr('Ações')}</span></th>
              </tr>
            </thead>
            <tbody>
              {entries.map(entry => (
                <tr key={entry.id}>
                  <td className="muted" style={{ whiteSpace: 'nowrap' }}>{dateOnly(entry.date)}</td>
                  <td style={{ minWidth: '180px' }}>
                    <strong>{shownCategory(entry.category)}</strong>
                    {campaignTitle(entry.campaignId) && <span className="tag" style={{ marginLeft: '6px' }}>{campaignTitle(entry.campaignId)}</span>}
                    {entry.description && <span className="list-row-meta" style={{ display: 'block' }}>{shownDescription(entry.description)}</span>}
                  </td>
                  <td className="muted">{nameOf(entry.memberId) || '—'}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 600, color: entry.kind === 'entrada' ? 'var(--success)' : 'var(--danger)' }}>
                    {entry.kind === 'entrada' ? '+' : '−'} {money(entry.amountCents)}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <MoreMenu label={tr('Opções do lançamento {0}', shownCategory(entry.category))} actions={[{ label: tr('Apagar'), icon: 'trash', danger: true, onSelect: () => remove(entry) }]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {form && (
        <Modal title={tr('Novo lançamento')} onClose={() => setForm(null)} width={560} onSubmit={save}>
          <div className="form-grid">
            <div className="is-wide">
              <span className="form-label" id="fin-kind">{tr('Tipo')}</span>
              <div className="guardian-mode" role="radiogroup" aria-labelledby="fin-kind">
                {[['entrada', tr('Entrada')], ['saida', tr('Saída')]].map(([value, label]) => (
                  <label key={value} className={form.kind === value ? 'is-selected' : ''}>
                    <input type="radio" name="fin-kind" value={value} checked={form.kind === value} onChange={set('kind')} /> {label}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="form-label" htmlFor="fin-category">{tr('Categoria')}</label>
              <input id="fin-category" className="form-input" list="fin-categories" maxLength={60} required value={form.category} onChange={set('category')} data-autofocus />
              <datalist id="fin-categories">{CATEGORIES.map(c => <option key={c} value={shownCategory(c)} />)}</datalist>
            </div>
            <div>
              <label className="form-label" htmlFor="fin-amount">{trx('Valor ({0})', currency)}</label>
              <input id="fin-amount" className="form-input" type="number" inputMode="decimal" min="0.01" step="0.01" required value={form.amount} onChange={set('amount')} />
            </div>
            <div>
              <label className="form-label" htmlFor="fin-date">{tr('Data')}</label>
              <input id="fin-date" className="form-input" type="date" required value={form.date} onChange={set('date')} />
            </div>
            <div>
              <label className="form-label" htmlFor="fin-member">{trx('Membro {0}', <span className="faint" style={{ fontWeight: 400 }}>{tr('(opcional)')}</span>)}</label>
              <select id="fin-member" className="form-input" value={form.memberId} onChange={set('memberId')}>
                <option value="">{tr('Nenhum')}</option>
                {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
            {form.kind === 'entrada' && campaigns.some(c => !c.closedAt) && (
              <div className="is-wide">
                <label className="form-label" htmlFor="fin-campaign">{trx('Campanha {0}', <span className="faint" style={{ fontWeight: 400 }}>{tr('(opcional: sobe o termómetro)')}</span>)}</label>
                <select id="fin-campaign" className="form-input" value={form.campaignId} onChange={set('campaignId')}>
                  <option value="">{tr('Nenhuma')}</option>
                  {campaigns.filter(c => !c.closedAt).map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
                </select>
              </div>
            )}
            <div className="is-wide">
              <label className="form-label" htmlFor="fin-description">{trx('Descrição {0}', <span className="faint" style={{ fontWeight: 400 }}>{tr('(opcional)')}</span>)}</label>
              <input id="fin-description" className="form-input" maxLength={300} value={form.description} onChange={set('description')} placeholder={tr('Ex.: Oferta do culto de jovens')} />
            </div>
          </div>
          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={() => setForm(null)}>{tr('Cancelar')}</button>
            <button type="submit" className="form-btn primary" disabled={saving}>{saving ? tr('Registrando…') : tr('Registrar')}</button>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default Finance;
