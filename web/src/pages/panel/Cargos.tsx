import { useEffect, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { CARGOS } from '../../lib/cargos';
import { cargoTitleLabel, titlesOf, MAX_TITLES } from '../../lib/cargoTitles';
import CargoTitleOptions from '../../components/CargoTitleOptions';
import Icon from '../../components/Icon';
import Avatar from '../../components/Avatar';
import PageHeader from '../../components/PageHeader';
import EmptyState from '../../components/EmptyState';
import { tr, trx, trData } from '../../lib/i18n';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

/** Liderança: quem é secretário(a), tesoureiro(a) ou regente. Cada cargo abre o painel da sua área. */
const Cargos = () => {
  const { user } = useAuth();
  const [members, setMembers] = useState<any[] | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [requests, setRequests] = useState<any[]>([]);

  useEffect(() => {
    api.getChurchMembers(user!.churchId!)
      .then(res => setMembers(res.data || []))
      .catch(() => { setMembers([]); notify(tr('Não foi possível carregar os membros')); });
    api.getCargoRequests().then(res => setRequests(res.data || [])).catch(() => setRequests([]));
  }, [user]);

  // Pedido do cadastro ("Qual é o seu cargo?"): aprovar põe o título no perfil e abre o painel do cargo
  const decide = async (req: any, approve: boolean) => {
    setSaving(req.id);
    try {
      const res = approve ? await api.approveCargoRequest(req.id) : await api.rejectCargoRequest(req.id);
      setRequests(list => list.filter(r => r.id !== req.id));
      if (approve) setMembers(list => (list || []).map(m => (m.id === req.id ? { ...m, cargoTitle: res.data.cargoTitle, cargoTitles: res.data.cargoTitles } : m)));
      notify(res.message, 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível responder ao pedido'));
    } finally {
      setSaving(null);
    }
  };

  // Até 3 cargos por jovem: tirar um cargo (o painel dele sai junto) ou dar um cargo direto
  const removeTitle = async (member: any, key: string) => {
    if (!confirm(tr('Tirar o cargo "{0}" de {1}?', cargoTitleLabel(key), member.name))) return;
    try {
      const res = await api.removeCargoTitle(member.id, key);
      setMembers(list => (list || []).map(m => (m.id === member.id ? { ...m, cargoTitle: res.data.cargoTitle, cargoTitles: res.data.cargoTitles } : m)));
      notify(res.message, 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível tirar o cargo'));
    }
  };
  const addTitle = async (member: any, key: string) => {
    if (!key) return;
    setSaving(member.id);
    try {
      const res = await api.addCargoTitle(member.id, key);
      setMembers(list => (list || []).map(m => (m.id === member.id ? { ...m, cargoTitle: res.data.cargoTitle, cargoTitles: res.data.cargoTitles } : m)));
      setRequests(list => list.filter(r => !(r.id === member.id && r.cargoRequest === key)));
      notify(res.message, 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível dar o cargo'));
    } finally {
      setSaving(null);
    }
  };

  const change = async (member: any, cargo: string) => {
    setSaving(member.id);
    try {
      const res = await api.setCargo(member.id, cargo || null);
      setMembers(list => (list || []).map(m => (m.id === member.id ? { ...m, cargo: res.data.cargo } : m)));
      notify(res.message, 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível mudar o cargo'));
    } finally {
      setSaving(null);
    }
  };

  return (
    <div>
      <PageHeader title={tr('Cargos')} subtitle={tr('Cada jovem pode ter até 3 cargos. Cada cargo com painel abre o painel da área no menu da conta. Os líderes entram em todos.')} />

      {requests.length > 0 && (
        <section aria-labelledby="cargo-requests" style={{ marginBottom: '24px' }}>
          <h2 id="cargo-requests" className="list-label">{tr('Pedidos de cargo · {0}', requests.length)}</h2>
          <div className="card">
            {requests.map(r => (
              <div key={r.id} className="list-row cargo-request">
                <Avatar name={r.name} profileImage={r.profileImage} size={40} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="list-row-title"><span className="truncate">{r.name}</span></span>
                  <span className="list-row-meta" style={{ display: 'block' }}>{trx('Pediu: {0}', <strong>{trData(r.requestLabel)}</strong>)}</span>
                </span>
                <span className="cargo-request-actions">
                  <button type="button" className="uk-button uk-button-default uk-button-small" disabled={saving === r.id} onClick={() => decide(r, false)}>{tr('Recusar')}</button>
                  <button type="button" className="uk-button uk-button-primary uk-button-small" disabled={saving === r.id} onClick={() => decide(r, true)}>
                    <Icon name="check" size={16} /> {tr('Aprovar')}
                  </button>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
      {members === null ? (
        <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>
      ) : members.length === 0 ? (
        <div className="card"><EmptyState icon="users" title={tr('Ainda não há membros')} /></div>
      ) : (
        <div className="card table-scroll">
          <table className="data-table">
            <thead>
              <tr><th scope="col">{trx('Membro · cargos (até {0})', MAX_TITLES)}</th><th scope="col">{tr('Painel extra')}</th></tr>
            </thead>
            <tbody>
              {members.map(m => {
                const leader = m.role === 'leader' || m.role === 'admin';
                const eligible = !m.isMinor && (m.status || 'active') === 'active';
                return (
                  <tr key={m.id}>
                    <td>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 600, minWidth: '180px' }}>
                        <Avatar name={m.name} profileImage={m.profileImage} size={32} />
                        <span>
                          {m.name}
                          <span className="cargo-title-list">
                            {titlesOf(m).map(t => (
                              <span key={t} className="cargo-title-chip">
                                {cargoTitleLabel(t)}
                                <button type="button" className="link-btn" aria-label={tr('Tirar o cargo {0} de {1}', cargoTitleLabel(t), m.name)} onClick={() => removeTitle(m, t)}>×</button>
                              </span>
                            ))}
                            {titlesOf(m).length < MAX_TITLES && (
                              <select className="form-input cargo-add" aria-label={tr('Dar um cargo a {0}', m.name)} value="" disabled={saving === m.id}
                                onChange={e => addTitle(m, e.target.value)}>
                                <CargoTitleOptions gender={m.gender} exclude={titlesOf(m)} placeholder={titlesOf(m).length ? tr('+ Outro cargo') : tr('+ Dar cargo')} />
                              </select>
                            )}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td style={{ width: '280px' }}>
                      {leader ? (
                        <span className="muted">{tr('Líder · todos os painéis')}</span>
                      ) : (
                        <>
                          <select className="form-input" aria-label={tr('Cargo de {0}', m.name)} value={m.cargo || ''}
                            disabled={saving === m.id || (!eligible && !m.cargo)} onChange={e => change(m, e.target.value)}>
                            <option value="">{tr('Sem cargo')}</option>
                            {CARGOS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                          </select>
                          {!eligible && <span className="form-hint" style={{ display: 'block' }}>{tr('Só adultos com a conta ativa.')}</span>}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default Cargos;
