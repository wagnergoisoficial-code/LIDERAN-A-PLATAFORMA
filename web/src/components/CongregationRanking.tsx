import React, { useEffect, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Icon from './Icon';
import { tr } from '../lib/i18n';

interface Row { id: string; name: string; members: number; meetings: number; presences: number; rate: number | null }
interface Congregation { id: string; name: string; members: number }

const MONTHS = [
  tr('janeiro'), tr('fevereiro'), tr('março'), tr('abril'), tr('maio'), tr('junho'),
  tr('julho'), tr('agosto'), tr('setembro'), tr('outubro'), tr('novembro'), tr('dezembro'),
];
const thisMonth = () => new Date().toISOString().slice(0, 7);
const shift = (month: string, step: number) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + step, 1));
  return d.toISOString().slice(0, 7);
};
const monthName = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[m - 1]}${y !== new Date().getFullYear() ? tr(' de {0}', y) : ''}`;
};
const MEDALS = ['🥇', '🥈', '🥉'];

/**
 * Campeonato entre as igrejas da comunidade: percentagem de presença no mês.
 * Quem ainda não escolheu a sua igreja escolhe aqui (só uma vez).
 */
const CongregationRanking: React.FC<{ hideChoose?: boolean }> = ({ hideChoose }) => {
  const { user, refreshUser } = useAuth();
  const [month, setMonth] = useState(thisMonth);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [congregations, setCongregations] = useState<Congregation[]>([]);
  const [mine, setMine] = useState<string | null>(user?.congregationId || null);
  const [choosing, setChoosing] = useState(false);

  useEffect(() => {
    api.getCongregations()
      .then(res => { setCongregations(res.data.congregations || []); setMine(res.data.mine || null); })
      .catch(() => setCongregations([]));
  }, []);

  useEffect(() => {
    setRows(null);
    api.getCongregationRanking(month).then(res => setRows(res.data.congregations || [])).catch(() => setRows([]));
  }, [month]);

  // Com menos de duas igrejas não há campeonato
  if (congregations.length < 2) return null;

  const choose = async (id: string) => {
    const name = congregations.find(c => c.id === id)?.name;
    if (!confirm(tr('A sua igreja é a {0}? Depois só a secretaria pode mudar.', name))) return;
    setChoosing(true);
    try {
      await api.chooseMyCongregation(id);
      setMine(id);
      await refreshUser();
      UIkit.notification({ message: tr('Bem-vindo ao time da {0}!', name), status: 'success', pos: 'top-right' });
    } catch (err: any) {
      UIkit.notification({ message: err.message || tr('Não foi possível escolher a igreja'), status: 'danger', pos: 'top-right' });
    } finally {
      setChoosing(false);
    }
  };

  const best = rows?.find(r => r.rate !== null);

  return (
    <section className="section" aria-labelledby="hub-ranking">
      <div className="section-head">
        <h2 id="hub-ranking" className="list-label">{tr('Campeonato das igrejas')}</h2>
        <span className="ranking-month">
          <button type="button" className="action-btn" onClick={() => setMonth(m => shift(m, -1))} aria-label={tr('Mês anterior')}>
            <Icon name="chevron-left" size={18} />
          </button>
          <span>{monthName(month)}</span>
          <button type="button" className="action-btn" disabled={month >= thisMonth()} onClick={() => setMonth(m => shift(m, 1))} aria-label={tr('Mês seguinte')}>
            <Icon name="chevron-right" size={18} />
          </button>
        </span>
      </div>

      {!mine && !hideChoose && (
        <div className="card ranking-choose">
          <p className="ranking-choose-title">{tr('Qual é a sua igreja?')}</p>
          <p className="ranking-choose-text">{tr('A sua presença nos encontros conta pontos para ela.')}</p>
          <div className="ranking-choose-options">
            {congregations.map(c => (
              <button key={c.id} type="button" className="uk-button uk-button-default" disabled={choosing} onClick={() => void choose(c.id)}>{c.name}</button>
            ))}
          </div>
        </div>
      )}

      <div className="card ranking-card">
        {rows === null ? (
          <div className="loading-block" role="status" aria-label={tr('Carregando')}><span uk-spinner="ratio: 0.8"></span></div>
        ) : (
          <>
            <ol className="ranking-list">
              {rows.map((r, i) => (
                <li key={r.id} className={`ranking-row${r.id === mine ? ' is-mine' : ''}${best && r.id === best.id ? ' is-first' : ''}`}>
                  <span className="ranking-pos" aria-hidden="true">{r.rate !== null && i < 3 ? MEDALS[i] : tr('{0}º', i + 1)}</span>
                  <span className="ranking-body">
                    <span className="ranking-name">
                      {r.name}{r.id === mine && <span className="tag">{tr('Sua igreja')}</span>}
                    </span>
                    <span className="ranking-bar" aria-hidden="true"><span style={{ width: `${r.rate ?? 0}%` }} /></span>
                    <span className="ranking-meta">
                      {r.rate === null ? tr('Ainda sem chamadas neste mês') : tr('{0} {1} em {2} {3} · {4} {5}', r.presences, r.presences === 1 ? tr('presença') : tr('presenças'), r.meetings, r.meetings === 1 ? tr('encontro') : tr('encontros'), r.members, r.members === 1 ? tr('jovem') : tr('jovens'))}
                    </span>
                  </span>
                  <span className="ranking-rate">{r.rate === null ? '—' : `${Math.round(r.rate)}%`}</span>
                </li>
              ))}
            </ol>
            <p className="ranking-note">{tr('Conta a percentagem de presença: a igreja pequena pode ganhar da grande.')}</p>
          </>
        )}
      </div>
    </section>
  );
};

export default CongregationRanking;
