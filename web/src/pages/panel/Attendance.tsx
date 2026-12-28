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
import DoorQrCard from '../../components/DoorQrCard';
import { canOpen } from '../../lib/cargos';
import { tr, trx, trData, trKey, LOCALE } from '../../lib/i18n';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

interface RollCall { id: string; date: string; title: string; presentIds: string[]; congregationId?: string | null }
// base: quem estava na chamada quando a correção abriu (quem marcar pelo QR entretanto não sai)
// thenQr: depois de criar, abre o QR de presença
interface Draft { id?: string; date: string; title: string; present: string[]; congregationId: string; base?: string[]; thenQr?: boolean }
interface Congregation { id: string; name: string }
interface Visitor {
  id: string; name: string; invitedByText?: string | null; status: 'pending' | 'confirmed' | 'rejected'; createdAt: string;
  invitedBy?: { id: string; name: string } | null; rollCall: { id: string; title: string; date: string; congregationId?: string | null };
}

// "joao" → João Silva: sem acentos e sem maiúsculas; só sugere quando há um único nome que combina
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const guessInviter = (text: string | null | undefined, members: { id: string; name: string }[]) => {
  const t = plain(text || '');
  if (t.length < 2) return '';
  const hits = members.filter(m => plain(m.name).startsWith(t) || plain(m.name).split(' ')[0] === t.split(' ')[0]);
  return hits.length === 1 ? hits[0].id : '';
};

// A participação conta as últimas chamadas
const RECENT = 10;
// O título fica gravado em português; cada pessoa vê estes no seu idioma (os que alguém escreveu ficam iguais)
const TITLES: string[] = [trKey('Culto de jovens'), trKey('Ensaio'), trKey('Reunião'), trKey('Encontro')];
const shownTitle = (title: string) => (TITLES.includes(title) ? trData(title) : title);
const storedTitle = (shown: string) => TITLES.find(t => trData(t) === shown.trim()) || shown;
const today = () => new Date().toLocaleDateString('en-CA');
// O dia da chamada não tem hora: lê-se em UTC para não mudar de dia
const dayOf = (iso: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }) =>
  new Date(iso).toLocaleDateString(LOCALE, { timeZone: 'UTC', ...opts });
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
  const [visitors, setVisitors] = useState<Visitor[]>([]);
  const [inviter, setInviter] = useState<Record<string, string>>({});
  const [addingFor, setAddingFor] = useState<RollCall | null>(null);
  const [newVisitor, setNewVisitor] = useState({ name: '', invitedById: '' });
  const loadVisitors = () => api.getVisitors().then(res => setVisitors(res.data || [])).catch(() => setVisitors([]));
  const [congregations, setCongregations] = useState<Congregation[]>([]);
  // O auxiliar da secretaria só vê e faz a chamada da sua igreja
  const helperOf = !canOpen(user, 'secretario') && user?.cargo === 'auxiliar' ? user.congregationId || null : null;
  const [filter, setFilter] = useState<string>(helperOf || '');

  useEffect(() => {
    api.getRollCalls().then(res => setCalls(res.data || [])).catch(() => { setCalls([]); notify(tr('Não foi possível carregar as chamadas')); });
    api.getChurchMembers(user!.churchId!)
      .then(res => setMembers((res.data || []).filter((m: any) => (m.status || 'active') === 'active').sort((a: any, b: any) => a.name.localeCompare(b.name, 'pt'))))
      .catch(() => setMembers([]));
    api.getEvents().then(res => setEvents(res.data || [])).catch(() => setEvents([]));
    api.getCongregations().then(res => setCongregations(res.data.congregations || [])).catch(() => setCongregations([]));
    loadVisitors();
  }, [user]);

  const congregationName = (id?: string | null) => (id ? congregations.find(c => c.id === id)?.name || tr('Igreja') : tr('Todas as igrejas'));
  // Jovens de uma igreja (vazio: todos)
  const membersOf = (id: string) => (id ? members.filter(m => m.congregationId === id) : members);
  // Chamadas que contam para uma igreja: as dela e as de todas as igrejas
  const callsOf = (id: string) => (calls || []).filter(c => !id || !c.congregationId || c.congregationId === id);
  const newDraft = (thenQr = false) => setDraft({ date: today(), title: shownTitle(TITLES[0]), present: [], congregationId: helperOf || filter, thenQr });

  // Encontros da agenda nesse dia sugerem o nome da chamada
  const suggestions = draft
    ? [...new Set([...events.filter(e => new Date(e.startDate).toLocaleDateString('en-CA') === draft.date).map(e => e.title), ...TITLES.map(shownTitle)])]
    : [];

  const toggle = (id: string) => setDraft(d => d && { ...d, present: d.present.includes(id) ? d.present.filter(x => x !== id) : [...d.present, id] });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    try {
      const res = await api.saveRollCall({
        date: draft.date, title: storedTitle(draft.title), presentIds: draft.present, congregationId: draft.congregationId || null,
        ...(draft.base && { baseIds: draft.base }),
      }, draft.id);
      setCalls(list => [res.data, ...(list || []).filter(c => c.id !== res.data.id)].sort(byDate));
      setDraft(null);
      if (draft.thenQr && res.data.date.slice(0, 10) === today()) setQrFor(res.data.id);
      else notify(res.message, 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível guardar a chamada'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (call: RollCall) => {
    if (!confirm(tr('Apagar a chamada "{0}" de {1}?', shownTitle(call.title), dayOf(call.date)))) return;
    try {
      await api.deleteRollCall(call.id);
      setCalls(list => (list || []).filter(c => c.id !== call.id));
      notify(tr('Chamada apagada'), 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível apagar'));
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
    loadVisitors();
  };

  // Visitantes do QR: a secretaria confirma (e escolhe quem convidou) ou recusa
  const pendingVisitors = visitors.filter(v => v.status === 'pending' && (!filter || !v.rollCall.congregationId || v.rollCall.congregationId === filter));
  const inviterOf = (v: Visitor) => inviter[v.id] ?? guessInviter(v.invitedByText, members);
  const confirmVisitor = async (v: Visitor) => {
    try {
      const res = await api.confirmVisitor(v.id, inviterOf(v) || null);
      setVisitors(list => list.map(x => (x.id === v.id ? { ...x, ...res.data } : x)));
      notify(res.message, 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível confirmar'));
    }
  };
  const rejectVisitor = async (v: Visitor) => {
    if (!confirm(tr('Recusar o visitante "{0}"?', v.name))) return;
    try {
      const res = await api.rejectVisitor(v.id);
      setVisitors(list => list.map(x => (x.id === v.id ? { ...x, ...res.data } : x)));
    } catch (err: any) {
      notify(err.message || tr('Não foi possível recusar'));
    }
  };
  const addVisitor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addingFor) return;
    try {
      const res = await api.addVisitor(addingFor.id, { name: newVisitor.name.trim(), invitedById: newVisitor.invitedById || null });
      setVisitors(list => [res.data, ...list]);
      setAddingFor(null);
      setNewVisitor({ name: '', invitedById: '' });
      notify(res.message, 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível adicionar'));
    }
  };

  return (
    <div>
      <PageHeader title={helperOf ? tr('Presença · {0}', congregationName(helperOf)) : tr('Controle de presença')} subtitle={tr('Acompanhar a participação: uma chamada por encontro.')}
        actions={<button type="button" className="uk-button uk-button-primary" onClick={() => newDraft()}>
          <Icon name="plus" size={18} /> {tr('Nova chamada')}
        </button>} />

      {!helperOf && congregations.length > 0 && (
        <div className="bible-segment cong-filter" role="tablist" aria-label={tr('Igreja')}>
          {[['', tr('Todas as igrejas')], ...congregations.map(c => [c.id, c.name])].map(([id, label]) => (
            <button key={id || 'todas'} type="button" role="tab" aria-selected={filter === id}
              className={`bible-segment-btn${filter === id ? ' is-active' : ''}`} onClick={() => setFilter(id)}>{label}</button>
          ))}
        </div>
      )}

      {calls !== null && (
        <div className="qr-banner card">
          <span className="qr-banner-icon" aria-hidden="true"><Icon name="qr" size={26} /></span>
          <span className="qr-banner-text">
            <strong>{todayCalls.length ? tr('Presença por QR') : tr('Tem encontro hoje?')}</strong>
            <span className="muted">{todayCalls.length
              ? tr('Mostre o QR na tela. Cada jovem aponta a câmera e a presença entra sozinha.')
              : tr('Crie a chamada de hoje e mostre o QR. Os jovens marcam a presença com a câmera.')}</span>
          </span>
          <span className="qr-banner-actions">
            {todayCalls.length
              ? todayCalls.slice(0, 3).map(c => (
                <button key={c.id} type="button" className="uk-button uk-button-primary" onClick={() => setQrFor(c.id)}>
                  <Icon name="qr" size={18} /> {todayCalls.length > 1 ? (c.congregationId ? congregationName(c.congregationId) : shownTitle(c.title)) : tr('Mostrar QR')}
                </button>
              ))
              : <button type="button" className="uk-button uk-button-default" onClick={() => newDraft(true)}><Icon name="plus" size={18} /> {tr('Criar e mostrar QR')}</button>}
          </span>
        </div>
      )}

      <DoorQrCard />

      {pendingVisitors.length > 0 && (
        <section aria-labelledby="visitors-title" style={{ marginBottom: '20px' }}>
          <h2 id="visitors-title" className="list-label">{tr('Visitantes a confirmar · {0}', pendingVisitors.length)}</h2>
          <div className="card">
            {pendingVisitors.map(v => (
              <div key={v.id} className="list-row visitor-row">
                <span className="visitor-icon" aria-hidden="true"><Icon name="heart" size={18} /></span>
                <span style={{ flex: '1 1 200px', minWidth: 0 }}>
                  <span className="list-row-title"><span className="truncate">{v.name}</span></span>
                  <span className="list-row-meta" style={{ display: 'block', whiteSpace: 'normal' }}>
                    {shownTitle(v.rollCall.title)} · {dayOf(v.rollCall.date, { day: '2-digit', month: '2-digit' })}
                    {v.invitedByText ? tr(' · disse que foi convidado por "{0}"', v.invitedByText) : tr(' · não disse quem convidou')}
                  </span>
                </span>
                <span className="visitor-actions">
                  <select className="form-input" aria-label={tr('Quem convidou {0}', v.name)} value={inviterOf(v)}
                    onChange={e => setInviter(m => ({ ...m, [v.id]: e.target.value }))}>
                    <option value="">{tr('Ninguém (sem pontos)')}</option>
                    {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                  <button type="button" className="uk-button uk-button-default uk-button-small" onClick={() => rejectVisitor(v)}>{tr('Recusar')}</button>
                  <button type="button" className="uk-button uk-button-primary uk-button-small" onClick={() => confirmVisitor(v)}><Icon name="check" size={16} /> {tr('Confirmar')}</button>
                </span>
              </div>
            ))}
            <p className="form-hint" style={{ margin: '8px 0 0' }}>{tr('Confirmar dá 50 pontos para quem convidou e para a igreja dele.')}</p>
          </div>
        </section>
      )}

      {calls === null ? (
        <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>
      ) : visibleCalls.length === 0 ? (
        <div className="card"><EmptyState icon="list" title={tr('Ainda não há chamadas')} text={tr('Em cada culto ou encontro, toque em "Nova chamada" e marque quem veio.')} /></div>
      ) : (
        <div className="panel-split">
          <section aria-labelledby="calls-title">
            <h2 id="calls-title" className="list-label">{tr('Chamadas · {0}', visibleCalls.length)}</h2>
            <div className="card table-scroll">
              <table className="data-table">
                <thead>
                  <tr><th scope="col">{tr('Data')}</th><th scope="col">{tr('Encontro')}</th><th scope="col">{tr('Presentes')}</th><th scope="col"><span className="visually-hidden">{tr('Ações')}</span></th></tr>
                </thead>
                <tbody>
                  {visibleCalls.map(call => (
                    <tr key={call.id}>
                      <td className="muted" style={{ whiteSpace: 'nowrap' }}>{dayOf(call.date)}</td>
                      <td style={{ minWidth: '160px' }}>
                        <strong>{shownTitle(call.title)}</strong>
                        {congregations.length > 0 && !helperOf && <span className="muted" style={{ display: 'block', fontSize: '13px' }}>{congregationName(call.congregationId)}</span>}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {call.presentIds.length}{members.length ? <span className="muted"> {tr('de {0}', membersOf(call.congregationId || '').length)}</span> : null}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <MoreMenu label={tr('Opções da chamada {0}', shownTitle(call.title))} actions={[
                          ...(call.date.slice(0, 10) === today() ? [{ label: tr('QR de presença'), icon: 'qr' as const, onSelect: () => setQrFor(call.id) }] : []),
                          { label: tr('Adicionar visitante'), icon: 'user-plus' as const, onSelect: () => setAddingFor(call) },
                          { label: tr('Corrigir'), icon: 'pencil', onSelect: () => setDraft({ id: call.id, date: call.date.slice(0, 10), title: shownTitle(call.title), present: call.presentIds, base: call.presentIds, congregationId: call.congregationId || '' }) },
                          { label: tr('Apagar'), icon: 'trash', danger: true, onSelect: () => remove(call) },
                        ]} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-labelledby="participation-title">
            <h2 id="participation-title" className="list-label">{trx('Participação nas últimas {0} chamadas', Math.min(RECENT, recent.length))}</h2>
            <div className="card">
              {participation.map(m => (
                <div key={m.id} className="list-row">
                  <Avatar name={m.name} profileImage={m.profileImage} size={36} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span className="list-row-title"><span className="truncate">{m.name}</span></span>
                    <span className="list-row-meta" style={{ display: 'block' }}>
                      {m.last ? tr('Última presença: {0}', dayOf(m.last.date, { day: '2-digit', month: '2-digit' })) : tr('Ainda sem presenças')}
                    </span>
                    <span className="meter" style={{ display: 'block', marginTop: '6px' }} aria-hidden="true">
                      <span style={{ display: 'block', height: '100%', width: `${m.total ? (m.count / m.total) * 100 : 0}%`, background: 'var(--accent)' }} />
                    </span>
                  </span>
                  <span style={{ flex: 'none', fontVariantNumeric: 'tabular-nums' }}>{tr('{0} de {1}', m.count, m.total)}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {qrFor && <AttendanceQr rollCallId={qrFor} onClose={closeQr} />}

      {addingFor && (
        <Modal title={tr('Visitante · {0}', shownTitle(addingFor.title))} onClose={() => setAddingFor(null)} width={460} onSubmit={addVisitor}>
          <label className="form-label" htmlFor="add-vis-name">{tr('Nome do visitante')}</label>
          <input id="add-vis-name" className="form-input" required minLength={2} maxLength={60} value={newVisitor.name}
            onChange={e => setNewVisitor({ ...newVisitor, name: e.target.value })} />
          <label className="form-label" htmlFor="add-vis-by" style={{ marginTop: '12px' }}>{tr('Quem convidou')}</label>
          <select id="add-vis-by" className="form-input" value={newVisitor.invitedById} onChange={e => setNewVisitor({ ...newVisitor, invitedById: e.target.value })}>
            <option value="">{tr('Ninguém (sem pontos)')}</option>
            {membersOf(addingFor.congregationId || '').map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={() => setAddingFor(null)}>{tr('Cancelar')}</button>
            <button type="submit" className="form-btn primary" disabled={newVisitor.name.trim().length < 2}>{tr('Adicionar')}</button>
          </div>
        </Modal>
      )}

      {draft && (
        <Modal title={draft.id ? tr('Corrigir chamada') : tr('Nova chamada')} onClose={() => setDraft(null)} width={680} onSubmit={save}>
          <div className="form-grid">
            <div>
              <label className="form-label" htmlFor="roll-date">{tr('Data')}</label>
              <input id="roll-date" className="form-input" type="date" required max={today()} value={draft.date}
                onChange={e => setDraft({ ...draft, date: e.target.value })} />
            </div>
            <div>
              <label className="form-label" htmlFor="roll-title">{tr('Encontro')}</label>
              <input id="roll-title" className="form-input" list="roll-titles" required maxLength={80} value={draft.title}
                onChange={e => setDraft({ ...draft, title: e.target.value })} />
              <datalist id="roll-titles">{suggestions.map(t => <option key={t} value={t} />)}</datalist>
            </div>
          </div>

          {!helperOf && congregations.length > 0 && (
            <div style={{ marginTop: '14px' }}>
              <label className="form-label" htmlFor="roll-cong">{tr('Igreja')}</label>
              <select id="roll-cong" className="form-input" value={draft.congregationId}
                onChange={e => {
                  const id = e.target.value;
                  const allowed = new Set(membersOf(id).map(m => m.id));
                  setDraft({ ...draft, congregationId: id, present: draft.present.filter(p => allowed.has(p)) });
                }}>
                <option value="">{tr('Todas as igrejas (encontro geral)')}</option>
                {congregations.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          )}

          <div className="section-head" style={{ marginTop: '18px' }}>
            <span className="list-label">{tr('Presentes · {0} de {1}', draft.present.length, draftMembers.length)}</span>
            <span style={{ display: 'flex', gap: '14px' }}>
              <button type="button" className="link-btn" onClick={() => setDraft({ ...draft, present: draftMembers.map(m => m.id) })}>{tr('Todos')}</button>
              <button type="button" className="link-btn" onClick={() => setDraft({ ...draft, present: [] })}>{tr('Nenhum')}</button>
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
            <button type="button" className="form-btn" onClick={() => setDraft(null)}>{tr('Cancelar')}</button>
            <button type="submit" className="form-btn primary" disabled={saving}>{saving ? tr('Guardando…') : draft.thenQr && draft.date === today() ? tr('Criar e mostrar QR') : tr('Guardar chamada')}</button>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default Attendance;
