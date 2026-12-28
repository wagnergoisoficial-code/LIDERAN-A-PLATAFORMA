import React, { useEffect, useMemo, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../../services/api';
import PageHeader from '../../components/PageHeader';
import Avatar from '../../components/Avatar';
import Icon from '../../components/Icon';
import { tr, trx, LOCALE } from '../../lib/i18n';

// Pontos de cada jovem: para a liderança responder na hora quem diz que "não está ganhando ponto"
interface Row { id: string; name: string; profileImage?: string | null; congregation: string | null; month: number; today: number; lastAt: string | null }
interface Detail {
  month: string; total: number;
  byAction: { action: string; label: string; points: number; times: number }[];
  recent: { label: string; points: number; at: string; counted: boolean }[];
}
type Filter = 'todos' | 'sem-igreja' | 'zero';

const MONTHS = ['janeiro', 'fevereiro', tr('março'), 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const monthName = (m: string) => MONTHS[Number(m.slice(5, 7)) - 1] || m;
const when = (iso: string) => new Date(iso).toLocaleString(LOCALE, { timeZone: 'America/New_York', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const MemberPoints = () => {
  const [data, setData] = useState<{ month: string; members: Row[] } | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('todos');
  const [open, setOpen] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, Detail | 'erro'>>({});

  useEffect(() => {
    api.getMemberPoints().then(res => setData(res.data)).catch((err: any) => UIkit.notification({ message: err.message || tr('Não foi possível carregar'), status: 'danger', pos: 'top-right' }));
  }, []);

  const toggle = (id: string) => {
    setOpen(o => (o === id ? null : id));
    if (!details[id]) api.getMemberPointsDetail(id).then(res => setDetails(d => ({ ...d, [id]: res.data }))).catch(() => setDetails(d => ({ ...d, [id]: 'erro' })));
  };

  const all = data?.members || [];
  const counts = { todos: all.length, 'sem-igreja': all.filter(m => !m.congregation).length, zero: all.filter(m => m.month === 0).length };
  const list = useMemo(() => all
    .filter(m => (filter === 'sem-igreja' ? !m.congregation : filter === 'zero' ? m.month === 0 : true))
    .filter(m => !q.trim() || fold(m.name).includes(fold(q.trim()))), [all, filter, q]);

  return (
    <div>
      <PageHeader title={tr('Pontos dos jovens')} subtitle={data ? tr('Pontos de {0}. Toque no jovem para ver de onde vieram os pontos.', monthName(data.month)) : tr('Toque no jovem para ver de onde vieram os pontos.')} />
      {!data ? (
        <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>
      ) : (
        <>
          <label className="visually-hidden" htmlFor="mp-search">{tr('Procurar jovem')}</label>
          <input id="mp-search" className="form-input" placeholder={tr('Procurar pelo nome…')} value={q} onChange={e => setQ(e.target.value)} />
          <div className="mp-filters" role="tablist" aria-label={tr('Filtrar')}>
            {([['todos', tr('Todos')], ['sem-igreja', tr('Sem igreja')], ['zero', tr('Zero no mês')]] as [Filter, string][]).map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={filter === k} className={`mp-filter${filter === k ? ' is-on' : ''}`} onClick={() => setFilter(k)}>
                {label} <span>{counts[k]}</span>
              </button>
            ))}
          </div>
          {filter === 'sem-igreja' && counts['sem-igreja'] > 0 && (
            <p className="form-hint">{tr('Quem está sem igreja ganha ponto, mas o ponto não entra no placar. Quando o jovem escolhe a igreja (ou a secretaria escolhe em Igrejas), os pontos do mês vão junto.')}</p>
          )}
          <ul className="card mp-list">
            {list.length === 0 && <li className="mp-empty muted">{tr('Ninguém por aqui.')}</li>}
            {list.map(m => {
              const d = details[m.id];
              const isOpen = open === m.id;
              return (
                <li key={m.id} className={`mp-item${isOpen ? ' is-open' : ''}`}>
                  <button type="button" className="mp-row" aria-expanded={isOpen} onClick={() => toggle(m.id)}>
                    <Avatar name={m.name} profileImage={m.profileImage} size={40} />
                    <span className="mp-who">
                      <strong>{m.name}</strong>
                      {m.congregation ? <span className="mp-meta">{m.congregation}</span> : <span className="mp-meta is-warn">{tr('Sem igreja: não conta no placar')}</span>}
                    </span>
                    <span className="mp-pts">
                      <strong>{m.month}</strong>
                      <span className="mp-meta">{m.today ? tr('+{0} hoje', m.today) : tr('nada hoje')}</span>
                    </span>
                    <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} />
                  </button>
                  {isOpen && (
                    <div className="mp-detail">
                      {!d ? <span uk-spinner="ratio: 0.6"></span> : d === 'erro' ? <p className="muted">{tr('Não foi possível carregar.')}</p> : d.total === 0 ? (
                        <p className="muted" style={{ margin: 0 }}>{trx('Nenhum ponto em {0}{1}.', monthName(d.month), m.lastAt ? '' : tr(' ainda'))}</p>
                      ) : (
                        <>
                          <h3 className="mp-sub">{tr('De onde vieram')}</h3>
                          <ul className="mp-actions">
                            {d.byAction.map(a => (
                              <li key={a.action}><span>{a.label} <span className="muted">{trx('· {0}×', a.times)}</span></span><strong>+{a.points}</strong></li>
                            ))}
                          </ul>
                          <h3 className="mp-sub">{tr('Últimas ações')}</h3>
                          <ul className="mp-actions is-recent">
                            {d.recent.map((r, i) => (
                              <li key={i}>
                                <span>{r.label}<span className="mp-meta">{when(r.at)}{!r.counted && tr(' · não contou para a igreja')}</span></span>
                                <strong>+{r.points}</strong>
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
};

export default MemberPoints;
