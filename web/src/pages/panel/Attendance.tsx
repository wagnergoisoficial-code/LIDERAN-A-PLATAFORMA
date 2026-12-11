import React, { useEffect, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import Avatar from '../../components/Avatar';
import Icon from '../../components/Icon';
import Modal from '../../components/Modal';
import MoreMenu from '../../components/MoreMenu';
import PageHeader from '../../components/PageHeader';
import EmptyState from '../../components/EmptyState';
import AttendanceQr from '../../components/AttendanceQr';
import { canOpen } from '../../lib/cargos';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

interface RollCall { id: string; date: string; title: string; presentIds: string[]; congregationId?: string | null }
// base: quem estava na chamada quando a correção abriu (quem marcar pelo QR entretanto não sai)
// thenQr: depois de criar, abre o QR de presença
interface Draft { id?: string; date: string; title: string; present: string[]; congregationId: string; base?: string[]; thenQr?: boolean }
interface Congregation { id: string; name: string }

// A participação conta as últimas chamadas
const RECENT = 10;
const TITLES = ['Culto de jovens', 'Ensaio', 'Reunião', 'Encontro'];
const today = () => new Date().toLocaleDateString('en-CA');
// O dia da chamada não tem hora: lê-se em UTC para não mudar de dia
const dayOf = (iso: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }) =>
  new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'UTC', ...opts });
const byDate = (a: RollCall, b: RollCall) => b.date.localeCompare(a.date);

/** Secretaria: uma chamada por encontro e a participação de cada jovem. */
const Attendance = () => {
  const { user } = useAuth();
  const [calls, setCalls] = useState<RollCall[] | null>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [qrFor, setQrFor] = useState<string | null>(null);
  const [congregations, setCongregations] = useState<Congregation[]>([]);
  // O auxiliar da secretaria só vê e faz a chamada da sua igreja
  const helperOf = !canOpen(user, 'secretario') && user?.cargo === 'auxiliar' ? user.congregationId || null : null;
  const [filter, setFilter] = useState<string>(helperOf || '');

  useEffect(() => {
    api.getRollCalls().then(res => setCalls(res.data || [])).catch(() => { setCalls([]); notify('Não foi possível carregar as chamadas'); });
    api.getChurchMembers(user!.churchId!)
      .then(res => setMembers((res.data || []).filter((m: any) => (m.status || 'active') === 'active').sort((a: any, b: any) => a.name.localeCompare(b.name, 'pt'))))
      .catch(() => setMembers([]));
    api.getEvents().then(res => setEvents(res.data || [])).catch(() => setEvents([]));
    api.getCongregations().then(res => setCongregations(res.data.congregations || [])).catch(() => setCongregations([]));
  }, [user]);

  const congregationName = (id?: string | null) => (id ? congregations.find(c => c.id === id)?.name || 'Igreja' : 'Todas as igrejas');
  // Jovens de uma igreja (vazio: todos)
  const membersOf = (id: string) => (id ? members.filter(m => m.congregationId === id) : members);
  // Chamadas que contam para uma igreja: as dela e as de todas as igrejas
  const callsOf = (id: string) => (calls || []).filter(c => !id || !c.congregationId || c.congregationId === id);
  const newDraft = (thenQr = false) => setDraft({ date: today(), title: TITLES[0], present: [], congregationId: helperOf || filter, thenQr });

  // Encontros da agenda nesse dia sugerem o nome da chamada
  const suggestions = draft
    ? [...new Set([...events.filter(e => new Date(e.startDate).toLocaleDateString('en-CA') === draft.date).map(e => e.title), ...TITLES])]
    : [];

  const toggle = (id: string) => setDraft(d => d && { ...d, present: d.present.includes(id) ? d.present.filter(x => x !== id) : [...d.present, id] });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    try {
      const res = await api.saveRollCall({
        date: draft.date, title: draft.title, presentIds: draft.present, congregationId: draft.congregationId || null,
        ...(draft.base && { baseIds: draft.base }),
      }, draft.id);
      setCalls(list => [res.data, ...(list || []).filter(c => c.id !== res.data.id)].sort(byDate));
      setDraft(null);
      if (draft.thenQr && res.data.date.slice(0, 10) === today()) setQrFor(res.data.id);
      else notify(res.message, 'success');
    } catch (err: any) {
      notify(err.message || 'Não foi possível guardar a chamada');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (call: RollCall) => {
    if (!confirm(`Apagar a chamada "${call.title}" de ${dayOf(call.date)}?`)) return;
    try {
      await api.deleteRollCall(call.id);
      setCalls(list => (list || []).filter(c => c.id !== call.id));
      notify('Chamada apagada', 'success');
    } catch (err: any) {
      notify(err.message || 'Não foi possível apagar');
    }
  };

  // Quem faltou mais aparece primeiro, para a liderança acompanhar
  const visibleCalls = callsOf(filter);
  const visibleMembers = membersOf(filter);
  const recent = visibleCalls.slice(0, RECENT);
  // Cada jovem conta as chamadas da sua igreja e as de todas as igrejas
  const participation = visibleMembers.map(m => {
    const mine = (calls || []).filter(c => !c.congregationId || c.congregationId === m.congregationId).slice(0, RECENT);
    return {
      ...m,
      total: mine.length,
      count: mine.filter(c => c.presentIds.includes(m.id)).length,
      last: (calls || []).find(c => c.presentIds.includes(m.id)),
    };
  }).sort((a, b) => a.count / (a.total || 1) - b.count / (b.total || 1) || a.name.localeCompare(b.name, 'pt'));
  const draftMembers = draft ? membersOf(draft.congregationId) : [];
  // Encontro de hoje: o QR fica à mão no topo
  const todayCalls = visibleCalls.filter(c => c.date.slice(0, 10) === today());
  const closeQr = (presentIds: string[]) => {
    setCalls(list => (list || []).map(c => (c.id === qrFor ? { ...c, presentIds } : c)));
    setQrFor(null);
  };

  return (
    <div>
      <PageHeader title={helperOf ? `Presença · ${congregationName(helperOf)}` : 'Controle de presença'} subtitle="Acompanhar a participação: uma chamada por encontro."
        actions={<button type="button" className="uk-button uk-button-primary" onClick={() => newDraft()}>
          <Icon name="plus" size={18} /> Nova chamada
        </button>} />

      {!helperOf && congregations.length > 0 && (
        <div className="bible-segment cong-filter" role="tablist" aria-label="Igreja">
          {[['', 'Todas as igrejas'], ...congregations.map(c => [c.id, c.name])].map(([id, label]) => (
            <button key={id || 'todas'} type="button" role="tab" aria-selected={filter === id}
              className={`bible-segment-btn${filter === id ? ' is-active' : ''}`} onClick={() => setFilter(id)}>{label}</button>
          ))}
        </div>
      )}

      {calls !== null && (
        <div className="qr-banner card">
          <span className="qr-banner-icon" aria-hidden="true"><Icon name="qr" size={26} /></span>
          <span className="qr-banner-text">
            <strong>{todayCalls.length ? 'Presença por QR' : 'Tem encontro hoje?'}</strong>
            <span className="muted">{todayCalls.length
              ? 'Mostre o QR na tela. Cada jovem aponta a câmera e a presença entra sozinha.'
              : 'Crie a chamada de hoje e mostre o QR. Os jovens marcam a presença com a câmera.'}</span>
          </span>
          <span className="qr-banner-actions">
            {todayCalls.length
              ? todayCalls.slice(0, 3).map(c => (
                <button key={c.id} type="button" className="uk-button uk-button-primary" onClick={() => setQrFor(c.id)}>
                  <Icon name="qr" size={18} /> {todayCalls.length > 1 ? (c.congregationId ? congregationName(c.congregationId) : c.title) : 'Mostrar QR'}
                </button>
              ))
              : <button type="button" className="uk-button uk-button-default" onClick={() => newDraft(true)}><Icon name="plus" size={18} /> Criar e mostrar QR</button>}
          </span>
        </div>
      )}

      {calls === null ? (
        <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>
      ) : visibleCalls.length === 0 ? (
        <div className="card"><EmptyState icon="list" title="Ainda não há chamadas" text='Em cada culto ou encontro, toque em "Nova chamada" e marque quem veio.' /></div>
      ) : (
        <div className="panel-split">
          <section aria-labelledby="calls-title">
            <h2 id="calls-title" className="list-label">Chamadas · {visibleCalls.length}</h2>
            <div className="card table-scroll">
              <table className="data-table">
                <thead>
                  <tr><th scope="col">Data</th><th scope="col">Encontro</th><th scope="col">Presentes</th><th scope="col"><span className="visually-hidden">Ações</span></th></tr>
                </thead>
                <tbody>
                  {visibleCalls.map(call => (
                    <tr key={call.id}>
                      <td className="muted" style={{ whiteSpace: 'nowrap' }}>{dayOf(call.date)}</td>
                      <td style={{ minWidth: '160px' }}>
                        <strong>{call.title}</strong>
                        {congregations.length > 0 && !helperOf && <span className="muted" style={{ display: 'block', fontSize: '13px' }}>{congregationName(call.congregationId)}</span>}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {call.presentIds.length}{members.length ? <span className="muted"> de {membersOf(call.congregationId || '').length}</span> : null}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <MoreMenu label={`Opções da chamada ${call.title}`} actions={[
                          ...(call.date.slice(0, 10) === today() ? [{ label: 'QR de presença', icon: 'qr' as const, onSelect: () => setQrFor(call.id) }] : []),
                          { label: 'Corrigir', icon: 'pencil', onSelect: () => setDraft({ id: call.id, date: call.date.slice(0, 10), title: call.title, present: call.presentIds, base: call.presentIds, congregationId: call.congregationId || '' }) },
                          { label: 'Apagar', icon: 'trash', danger: true, onSelect: () => remove(call) },
                        ]} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-labelledby="participation-title">
            <h2 id="participation-title" className="list-label">Participação nas últimas {Math.min(RECENT, recent.length)} chamadas</h2>
            <div className="card">
              {participation.map(m => (
                <div key={m.id} className="list-row">
                  <Avatar name={m.name} profileImage={m.profileImage} size={36} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span className="list-row-title"><span className="truncate">{m.name}</span></span>
                    <span className="list-row-meta" style={{ display: 'block' }}>
                      {m.last ? `Última presença: ${dayOf(m.last.date, { day: '2-digit', month: '2-digit' })}` : 'Ainda sem presenças'}
                    </span>
                    <span className="meter" style={{ display: 'block', marginTop: '6px' }} aria-hidden="true">
                      <span style={{ display: 'block', height: '100%', width: `${m.total ? (m.count / m.total) * 100 : 0}%`, background: 'var(--accent)' }} />
                    </span>
                  </span>
                  <span style={{ flex: 'none', fontVariantNumeric: 'tabular-nums' }}>{m.count} de {m.total}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {qrFor && <AttendanceQr rollCallId={qrFor} onClose={closeQr} />}

      {draft && (
        <Modal title={draft.id ? 'Corrigir chamada' : 'Nova chamada'} onClose={() => setDraft(null)} width={680} onSubmit={save}>
          <div className="form-grid">
            <div>
              <label className="form-label" htmlFor="roll-date">Data</label>
              <input id="roll-date" className="form-input" type="date" required max={today()} value={draft.date}
                onChange={e => setDraft({ ...draft, date: e.target.value })} />
            </div>
            <div>
              <label className="form-label" htmlFor="roll-title">Encontro</label>
              <input id="roll-title" className="form-input" list="roll-titles" required maxLength={80} value={draft.title}
                onChange={e => setDraft({ ...draft, title: e.target.value })} />
              <datalist id="roll-titles">{suggestions.map(t => <option key={t} value={t} />)}</datalist>
            </div>
          </div>

          {!helperOf && congregations.length > 0 && (
            <div style={{ marginTop: '14px' }}>
              <label className="form-label" htmlFor="roll-cong">Igreja</label>
              <select id="roll-cong" className="form-input" value={draft.congregationId}
                onChange={e => {
                  const id = e.target.value;
                  const allowed = new Set(membersOf(id).map(m => m.id));
                  setDraft({ ...draft, congregationId: id, present: draft.present.filter(p => allowed.has(p)) });
                }}>
                <option value="">Todas as igrejas (encontro geral)</option>
                {congregations.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          )}

          <div className="section-head" style={{ marginTop: '18px' }}>
            <span className="list-label">Presentes · {draft.present.length} de {draftMembers.length}</span>
            <span style={{ display: 'flex', gap: '14px' }}>
              <button type="button" className="link-btn" onClick={() => setDraft({ ...draft, present: draftMembers.map(m => m.id) })}>Todos</button>
              <button type="button" className="link-btn" onClick={() => setDraft({ ...draft, present: [] })}>Nenhum</button>
            </span>
          </div>
          <div className="roll-list">
            {draftMembers.map(m => {
              const on = draft.present.includes(m.id);
              return (
                <label key={m.id} className={`roll-item${on ? ' is-on' : ''}`}>
                  <input type="checkbox" checked={on} onChange={() => toggle(m.id)} />
                  <Avatar name={m.name} profileImage={m.profileImage} size={32} />
                  <span className="truncate">{m.name}</span>
                </label>
              );
            })}
          </div>

          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={() => setDraft(null)}>Cancelar</button>
            <button type="submit" className="form-btn primary" disabled={saving}>{saving ? 'Guardando…' : draft.thenQr && draft.date === today() ? 'Criar e mostrar QR' : 'Guardar chamada'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default Attendance;
