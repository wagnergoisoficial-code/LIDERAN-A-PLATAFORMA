import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import { useComposer } from '../components/Composer';
import Icon from '../components/Icon';
import { tr, trx } from '../lib/i18n';

// Meu dia: o que eu fiz e o que faltou (só a própria pessoa vê)
interface Item { key: string; label: string; times?: number; points?: number; max: number | null }
// reading: o próximo capítulo de quem está no plano de leitura
interface Day { reading?: { book: string; chapter: number } | null; day: string; total: number; done: Item[]; missing: Item[]; today: string; isToday: boolean; oldest: string; monthTotal: number }

const WEEK = [tr('domingo'), tr('segunda'), tr('terça'), tr('quarta'), tr('quinta'), tr('sexta'), tr('sábado')];
const MONTHS = [tr('janeiro'), tr('fevereiro'), tr('março'), tr('abril'), tr('maio'), tr('junho'),
  tr('julho'), tr('agosto'), tr('setembro'), tr('outubro'), tr('novembro'), tr('dezembro')];
// Onde se faz cada coisa que falta hoje (a missão do dia é a soma de outras: não leva a lugar nenhum)
const WHERE: Record<string, string> = { desafio: '/', pergunta: '/', interacao: '/', curtida: '/', story: '/', biblia: '/biblia', quiz: '/jogos/quiz' };
const shift = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const label = (d: Day) => {
  if (d.isToday) return tr('Hoje');
  if (d.day === shift(d.today, -1)) return tr('Ontem');
  const date = new Date(`${d.day}T12:00:00Z`);
  return tr('{0}, {1} de {2}', WEEK[date.getUTCDay()], date.getUTCDate(), MONTHS[date.getUTCMonth()]);
};

const MyDay = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { openComposer } = useComposer();
  const asked = params.get('d') || undefined;
  const [data, setData] = useState<Day | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setData(null); setError(null);
    api.getMyDay(asked).then(res => setData(res.data)).catch((err: any) => setError(err.message || tr('Não foi possível carregar o seu dia')));
  }, [asked]);

  const go = (day: string) => navigate(day === data?.today ? '/meu-dia' : `/meu-dia?d=${day}`, { replace: true });

  return (
    <div className="page is-narrow my-day">
      <button type="button" className="ghost-btn" style={{ paddingLeft: 0, marginBottom: '8px' }} onClick={() => navigate('/')}>
        <Icon name="arrow-left" size={18} /> {tr('Voltar ao feed')}
      </button>
      <h1 className="page-title">{tr('Meu dia')}</h1>
      {error ? (
        <div className="card empty-state"><p>{error}</p><Link to="/meu-dia">{tr('Ver hoje')}</Link></div>
      ) : !data ? (
        <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>
      ) : (
        <>
          <div className="my-day-nav">
            <button type="button" className="icon-btn" aria-label={tr('Dia anterior')} disabled={data.day <= data.oldest} onClick={() => go(shift(data.day, -1))}><Icon name="chevron-left" size={20} /></button>
            <span>{label(data)}</span>
            <button type="button" className="icon-btn" aria-label={tr('Próximo dia')} disabled={data.isToday} onClick={() => go(shift(data.day, 1))}><Icon name="chevron-right" size={20} /></button>
          </div>

          <section className="card my-day-total" aria-label={tr('Pontos do dia')}>
            <strong>+{data.total}</strong>
            <span>{data.total ? (data.isToday ? tr('pontos hoje') : tr('pontos neste dia')) : data.isToday ? tr('nenhum ponto ainda hoje') : tr('nenhum ponto neste dia')}</span>
            <span className="muted">{trx('No mês: {0} pontos', data.monthTotal)}</span>
          </section>

          {data.done.length > 0 && (
            <section className="card my-day-list" aria-labelledby="done-title">
              <h2 id="done-title" className="list-label">{tr('O que você fez')}</h2>
              <ul>
                {data.done.map(i => (
                  <li key={i.key}>
                    <span className="my-day-check is-done" aria-hidden="true"><Icon name="check" size={16} /></span>
                    <span className="my-day-what">{i.label}{(i.times || 0) > 1 && <span className="muted"> {trx('· {0} vezes', i.times)}</span>}</span>
                    <strong className="my-day-pts">+{i.points}</strong>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.missing.length > 0 && (
            <section className="card my-day-list" aria-labelledby="miss-title">
              <h2 id="miss-title" className="list-label">{data.isToday ? tr('Ainda dá para fazer hoje') : tr('O que faltou')}</h2>
              <ul>
                {data.missing.map(i => {
                  const where = i.key === 'biblia' && data.reading ? `/biblia/${data.reading.book}/${data.reading.chapter}` : WHERE[i.key];
                  const open = !data.isToday ? undefined : i.key === 'publicacao' ? () => openComposer() : where ? () => navigate(where) : undefined;
                  const row = (
                    <>
                      <span className="my-day-check" aria-hidden="true" />
                      <span className="my-day-what">{i.label}</span>
                      <span className="my-day-pts muted">{trx('até +{0}', i.max)}</span>
                    </>
                  );
                  return <li key={i.key}>{open ? <button type="button" className="my-day-go" onClick={open}>{row}<Icon name="chevron-right" size={18} /></button> : row}</li>;
                })}
              </ul>
              {data.isToday && <p className="form-hint" style={{ margin: '10px 0 0' }}>{tr('O Desafio do dia vale até as 21h. O resto vale até a meia-noite.')}</p>}
            </section>
          )}
        </>
      )}
    </div>
  );
};

export default MyDay;
