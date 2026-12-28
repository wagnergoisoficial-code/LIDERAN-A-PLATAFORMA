import React, { useEffect, useMemo, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import PageHeader from '../../components/PageHeader';
import Avatar from '../../components/Avatar';
import Icon from '../../components/Icon';
import { tr, trx, trData, LOCALE } from '../../lib/i18n';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

interface Person { id: string; name: string; profileImage?: string | null; title?: string | null; status?: string }
interface Row extends Person { received: number; onTime: number; late: number; waiting: number; averageHours: number | null }
interface Report { quarter: string; previous: string; next: string | null; rows: Row[] }

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const quarterLabel = (q: string) => { const [y, n] = q.split('-Q'); return tr('{0}º trimestre de {1}', n, y); };

/** Liderança: quem atende o "Precisa conversar?" e o relatório do trimestre (só números, nunca quem pediu). */
const Counselors = () => {
  const { user } = useAuth();
  const [list, setList] = useState<Person[] | null>(null);
  const [members, setMembers] = useState<Person[]>([]);
  const [search, setSearch] = useState('');
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    api.getCounselManage().then(res => setList(res.data || [])).catch((err: any) => { notify(err.message || tr('Não foi possível carregar')); setList([]); });
    api.getChurchMembers(user!.churchId!).then(res => setMembers((res.data || []).filter((m: Person) => (m.status || 'active') === 'active'))).catch(() => {});
  }, [user]);
  const loadReport = (quarter?: string) => api.getCounselReport(quarter).then(res => setReport(res.data)).catch(() => {});
  useEffect(() => { loadReport(); }, []);

  const toggle = async (person: Person, on: boolean) => {
    setBusy(person.id);
    try {
      const res = await api.setCounselor(person.id, on);
      setList(res.data || []);
      setSearch('');
      loadReport(report?.quarter);
    } catch (err: any) {
      notify(err.message || tr('Não foi possível guardar'));
    } finally {
      setBusy('');
    }
  };

  const found = useMemo(() => {
    const q = plain(search.trim());
    if (!q) return [];
    return members.filter(m => plain(m.name).includes(q) && !(list || []).some(c => c.id === m.id)).slice(0, 8);
  }, [members, search, list]);

  return (
    <div>
      <PageHeader title={tr('Precisa conversar?')} subtitle={tr('Escolha quem atende o botão do feed. O jovem escolhe uma dessas pessoas e a conversa vai para o PV dela.')} />

      <h2 className="list-label">{trx('Quem atende ({0})', list?.length ?? 0)}</h2>
      <div className="card counsel-list">
        {list === null ? <span uk-spinner="ratio: 0.7"></span> : list.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>{tr('Ninguém ainda. Procure o nome abaixo para adicionar.')}</p>
        ) : list.map(c => (
          <div key={c.id} className="counsel-row">
            <Avatar name={c.name} profileImage={c.profileImage} size={40} />
            <span className="counsel-who"><strong className="truncate">{c.name}</strong>{c.title && <span className="muted">{trData(c.title)}</span>}</span>
            <button type="button" className="icon-btn" aria-label={tr('Tirar {0} da lista', c.name)} disabled={busy === c.id} onClick={() => toggle(c, false)}><Icon name="close" size={18} /></button>
          </div>
        ))}
        <label className="form-label" htmlFor="counsel-search" style={{ marginTop: '14px' }}>{tr('Adicionar pessoa')}</label>
        <input id="counsel-search" className="form-input" placeholder={tr('Procure pelo nome')} autoComplete="off" value={search} onChange={e => setSearch(e.target.value)} />
        {found.map(m => (
          <button key={m.id} type="button" className="prophetic-person" disabled={busy === m.id} onClick={() => toggle(m, true)}>
            <Avatar name={m.name} profileImage={m.profileImage} size={32} /> <span className="truncate">{m.name}</span> <Icon name="plus" size={18} />
          </button>
        ))}
        {search.trim() && !found.length && <p className="form-hint">{tr('Ninguém com esse nome. A pessoa precisa ter conta na Fourux.')}</p>}
      </div>

      {report && (
        <>
          <div className="counsel-report-head">
            <h2 className="list-label">{trx('Relatório · {0}', quarterLabel(report.quarter))}</h2>
            <span>
              <button type="button" className="icon-btn" aria-label={tr('Trimestre anterior')} onClick={() => loadReport(report.previous)}><Icon name="chevron-left" size={18} /></button>
              <button type="button" className="icon-btn" aria-label={tr('Próximo trimestre')} disabled={!report.next} onClick={() => report.next && loadReport(report.next)}><Icon name="chevron-right" size={18} /></button>
            </span>
          </div>
          <p className="form-hint" style={{ marginTop: 0 }}>{tr('Só você vê. Mostra números, nunca quem pediu nem o que foi escrito.')}</p>
          <div className="card counsel-report">
            {report.rows.length === 0 ? <p className="muted" style={{ margin: 0 }}>{tr('Sem conselheiros neste trimestre.')}</p> : report.rows.map(r => (
              <div key={r.id} className="counsel-report-row">
                <span className="counsel-who"><strong className="truncate">{r.name}</strong>
                  <span className="muted">{r.received} {r.received === 1 ? tr('conversa recebida') : tr('conversas recebidas')}{r.averageHours !== null ? tr(' · responde em {0} h, em média', r.averageHours.toLocaleString(LOCALE)) : ''}</span>
                </span>
                {r.received > 0 && <span className="counsel-stats">
                  <span className="counsel-stat is-good" title={tr('Respondidas em até 24 horas')}><strong>{r.onTime}</strong> {tr('em 24 h')}</span>
                  {r.late > 0 && <span className="counsel-stat" title={tr('Respondidas depois de 24 horas')}><strong>{r.late}</strong> {tr('depois')}</span>}
                  {r.waiting > 0 && <span className="counsel-stat is-bad" title={tr('Ainda sem resposta')}><strong>{r.waiting}</strong> {tr('sem resposta')}</span>}
                </span>}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

export default Counselors;
