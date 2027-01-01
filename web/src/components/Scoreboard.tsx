import React, { useCallback, useEffect, useState } from 'react';
import UIkit from 'uikit';
import { Link } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Avatar from './Avatar';
import Icon from './Icon';
import Modal from './Modal';
import { useCountUp } from '../lib/motion';
import { pull, raceLine, spokenName } from '../lib/race';
import { tr, trx, lang, LOCALE } from '../lib/i18n';

// Outras telas avisam que deram pontos (ex.: ler um capítulo): o placar atualiza na hora
export const POINTS_EVENT = 'fourux-points';
export const announcePoints = () => window.dispatchEvent(new Event(POINTS_EVENT));

interface Board {
  month: string;
  churches: { id: string; name: string; points: number }[];
  myPoints: number;
  myCongregationId: string | null;
  top: { id: string; name: string; profileImage?: string | null; points: number }[];
  lastChampion: { name: string; points: number; month: string } | null;
  rules: { label: string; points: number; cap: number; shared?: boolean; minPoints?: number; maxPoints?: number }[];
  season?: {
    start: string;
    end: string;
    churches: { id: string; name: string; points: number; monthsWon: number }[];
    months: { month: string; winnerId: string; winner: string; points: number }[];
  };
}

const MEDALS = ['🥇', '🥈', '🥉'];
// 4º lugar (em inglês, 4th)
const place = (n: number) => {
  if (lang !== 'en') return `${n}º`;
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${(!teen && ['', 'st', 'nd', 'rd'][n % 10]) || 'th'}`;
};

/** Só o líder: zera todos os pontos (ex.: no dia do lançamento). Pede para escrever ZERAR. */
const ResetPoints: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  // Lançamento: apagar também as duplas e chamas de teste da Chama Viva
  const [flame, setFlame] = useState(true);
  if (!open) return <button type="button" className="link-btn score-reset-link" onClick={() => setOpen(true)}>{tr('Zerar os pontos')}</button>;
  // A palavra é a mesma nos dois idiomas: o servidor confere ZERAR
  const ready = word.trim().toUpperCase() === 'ZERAR';
  const reset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    try {
      const res = await api.resetPoints(word, flame);
      UIkit.notification({ message: res.message || tr('Pontos zerados'), status: 'success', pos: 'top-right' });
      setOpen(false);
      setWord('');
      announcePoints();
      if (flame) window.dispatchEvent(new Event('fourux:flame'));
    } catch (err: any) {
      UIkit.notification({ message: err.message || tr('Não foi possível zerar'), status: 'danger', pos: 'top-right' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="score-reset" onSubmit={reset}>
      <p><strong>{tr('Zerar todos os pontos?')}</strong> {tr('O placar das igrejas, o Campeonato do ano e os pontos de cada jovem voltam a zero. Não dá para desfazer.')}</p>
      <label className="anon-toggle" style={{ marginBottom: '10px' }}>
        <input type="checkbox" checked={flame} onChange={e => setFlame(e.target.checked)} />
        <span><strong>{tr('Apagar também os testes da Chama Viva')}</strong><span className="form-hint">{tr('Duplas, grupos, convites e chamas: todos começam do zero.')}</span></span>
      </label>
      <label className="form-label" htmlFor="score-reset-word">{tr('Para confirmar, escreva ZERAR')}</label>
      <div className="score-reset-row">
        <input id="score-reset-word" className="form-input" autoComplete="off" value={word} onChange={e => setWord(e.target.value)} placeholder={'ZERAR'} />
        <button type="submit" className="form-btn danger" disabled={!ready || busy}>{busy ? tr('Zerando…') : tr('Zerar agora')}</button>
      </div>
      <button type="button" className="link-btn" onClick={() => { setOpen(false); setWord(''); }}>{tr('Cancelar')}</button>
    </form>
  );
};
export const monthName = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString(LOCALE, { month: 'long' });
// "2026-12" → "dez/2026" (em inglês, "Dec 2026")
const monthShort = (month: string) => lang === 'en'
  ? new Date(`${month}-15T12:00:00Z`).toLocaleDateString(LOCALE, { month: 'short', year: 'numeric' })
  : `${new Date(`${month}-15T12:00:00Z`).toLocaleDateString(LOCALE, { month: 'short' }).replace('.', '')}/${month.slice(0, 4)}`;

// "UMADBRÁS Sede", "UMADBRÁS Waterbury"… → "Sede", "Waterbury" (o que todas têm em comum sai, para caber)
export const shortNames = (names: string[]) => {
  if (names.length < 2) return names;
  const words = names.map(n => n.split(' '));
  let common = 0;
  while (words.every(w => w.length > common + 1 && w[common] === words[0][common])) common++;
  return words.map(w => w.slice(common).join(' '));
};

// O que o topo do feed precisa do placar. Fica guardado neste aparelho: a pessoa entra, vê o último placar que viu e,
// quando chega o de agora, os números e a cor andam à frente dela
type Race = Pick<Board, 'month' | 'churches' | 'myCongregationId'>;
const raceKey = (userId: string) => `fourux:placar:${userId}`;
const lastRace = (userId?: string): Race | null => {
  try {
    const last = JSON.parse(localStorage.getItem(raceKey(userId || '')) || 'null') as Race | null;
    const month = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }).slice(0, 7);
    return last?.month === month ? last : null;
  } catch { return null; /* sem armazenamento */ }
};
const keepRace = (userId: string, { month, churches, myCongregationId }: Board) => {
  try { localStorage.setItem(raceKey(userId), JSON.stringify({ month, churches, myCongregationId })); } catch { /* sem armazenamento */ }
};

interface Side { id: string; label: string; points: number }
const Points: React.FC<{ value: number }> = ({ value }) => <strong>{useCountUp(value, 900, value).toLocaleString(LOCALE)}</strong>;

/** Duas igrejas: cabo de guerra. Cada uma fica sempre do mesmo lado, e a cor avança com os pontos. Um toque abre o placar. */
// plays: a pessoa soma pontos (a administração só olha, e ninguém lhe pergunta a igreja)
const Duel: React.FC<{ sides: Side[]; mine: string | null; plays: boolean; label: string; onOpen: () => void }> = ({ sides, mine, plays, label, onOpen }) => {
  const [left, right] = [...sides].sort((a, b) => a.label.localeCompare(b.label));
  const own = left.id === mine ? left : right.id === mine ? right : null;
  const line = own || plays ? raceLine(own && own.points, (own === left ? right : left).points) : tr('Ver o placar completo');
  return (
    <button type="button" className="duel" onClick={onOpen} aria-label={`${label}. ${line}`}>
      <span className={`duel-bar${Math.max(left.points, right.points) > 999 ? ' is-long' : ''}`} style={{ '--pull': `${pull(left.points, right.points)}%` } as React.CSSProperties}>
        <span className="duel-pull" />
        <span className="duel-side"><Points value={left.points} /> <span>{spokenName(left.label)}</span></span>
        <span className="duel-side"><span>{spokenName(right.label)}</span> <Points value={right.points} /></span>
      </span>
      <span className="duel-line">{line} <Icon name="chevron-right" size={16} /></span>
    </button>
  );
};

/** Placar do campeonato das igrejas: no topo do feed (um toque abre o completo) ou completo (Comunidade). */
// bar: no topo do feed. full: na página da Comunidade. window: aberto pelo ☰ (onClose)
const Scoreboard: React.FC<{ variant?: 'bar' | 'full' | 'window'; onClose?: () => void }> = ({ variant = 'bar', onClose = () => {} }) => {
  const { user, refreshUser } = useAuth();
  const [board, setBoard] = useState<Board | null>(null);
  const [last] = useState(() => lastRace(user?.id));
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);

  const load = useCallback(() => {
    api.getScoreboard().then(res => { setBoard(res.data); if (res.data && user) keepRace(user.id, res.data); }).catch(() => {});
  }, [user?.id]);

  // Pontos "ao vivo": atualiza a cada minuto, ao voltar à aba e quando a própria pessoa ganha pontos
  useEffect(() => {
    if (!user?.churchId) return;
    load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60000);
    const onFocus = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener(POINTS_EVENT, load);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onFocus); window.removeEventListener(POINTS_EVENT, load); };
  }, [user?.churchId, load]);

  const race: Race | null = board || last;
  const mine = race?.myCongregationId || user?.congregationId || null;
  const short = shortNames((race?.churches || []).map(c => c.name));
  const summary = race ? tr('Placar das igrejas em {0}: {1}. Ver detalhes', monthName(race.month), race.churches.map(c => tr('{0} {1} pontos', c.name, c.points)).join(', ')) : '';
  const duel = variant === 'bar' && race?.churches.length === 2
    ? <Duel sides={race.churches.map((c, i) => ({ id: c.id, label: short[i] || c.name, points: c.points }))} mine={mine} plays={user?.role !== 'admin'} label={summary} onOpen={() => setOpen(true)} />
    : null;

  if (!board || board.churches.length < 2) {
    // O placar de agora ainda não chegou: mostra o último que a pessoa viu
    return variant !== 'window' ? (board ? null : duel) : (
      <Modal title={tr('Placar')} onClose={onClose} width={520}>
        {board ? <p>{tr('O placar começa quando a comunidade tem duas igrejas ou mais.')}</p> : <div className="loading-block"><span uk-spinner="ratio: 0.8"></span></div>}
      </Modal>
    );
  }
  const leader = board.churches[0].points > 0 ? board.churches[0].id : null;
  const max = Math.max(1, ...board.churches.map(c => c.points));

  const choose = async (id: string) => {
    const name = board.churches.find(c => c.id === id)?.name;
    if (!confirm(tr('A sua igreja é a {0}? Depois só a secretaria pode mudar.', name))) return;
    setChoosing(true);
    try {
      await api.chooseMyCongregation(id);
      await refreshUser();
      load();
      UIkit.notification({ message: tr('Você agora soma pontos para a {0}!', name), status: 'success', pos: 'top-right' });
    } catch (err: any) {
      UIkit.notification({ message: err.message || tr('Não foi possível escolher a igreja'), status: 'danger', pos: 'top-right' });
    } finally {
      setChoosing(false);
    }
  };

  const details = (
    <div className="score-details">
      <ol className="score-list">
        {board.churches.map((c, i) => (
          <li key={c.id} className={`score-row${c.id === mine ? ' is-mine' : ''}`}>
            <span className="score-pos" aria-hidden="true">{c.points > 0 && i < 3 ? MEDALS[i] : place(i + 1)}</span>
            <span className="score-body">
              <span className="score-name">{c.name}{c.id === mine && <span className="score-you">{tr('sua igreja')}</span>}</span>
              <span className="score-bar" aria-hidden="true"><span style={{ width: `${(c.points / max) * 100}%` }} /></span>
            </span>
            <span className="score-points">{c.points}</span>
          </li>
        ))}
      </ol>

      {mine ? (
        <p className="score-mine">{trx('Os seus pontos em {0}: {1} · {2}', monthName(board.month), <strong>{board.myPoints}</strong>, <Link to="/meu-dia" onClick={() => setOpen(false)}>{tr('Ver o meu dia')}</Link>)}</p>
      ) : (
        <div className="score-choose">
          <p><strong>{tr('Qual é a sua igreja?')}</strong> {board.myPoints ? tr('Escolha para os seus pontos contarem para ela (você já tem {0}).', board.myPoints) : tr('Escolha para os seus pontos contarem para ela.')}</p>
          <div className="score-choose-options">
            {board.churches.map(c => (
              <button key={c.id} type="button" className="uk-button uk-button-default uk-button-small" disabled={choosing} onClick={() => choose(c.id)}>{c.name}</button>
            ))}
          </div>
        </div>
      )}

      {board.season && (
        <>
          <h3 className="score-h">{trx('Campeonato do ano · {0} a {1}', monthShort(board.season.start), monthShort(board.season.end))}</h3>
          <ol className="score-list score-season">
            {board.season.churches.map((c, i) => (
              <li key={c.id} className={`score-row${c.id === mine ? ' is-mine' : ''}`}>
                <span className="score-pos" aria-hidden="true">{place(i + 1)}</span>
                <span className="score-body">
                  <span className="score-name">{c.name}</span>
                  {c.monthsWon > 0 && <span className="score-trophies">{'🏆'.repeat(Math.min(c.monthsWon, 12))} {c.monthsWon === 1 ? tr('campeã de 1 mês') : tr('campeã de {0} meses', c.monthsWon)}</span>}
                </span>
                <span className="score-points">{c.points}</span>
              </li>
            ))}
          </ol>
          <p className="form-hint">{trx('Os pontos de cada mês ficam guardados e somam aqui. Em {0} sai a campeã do ano.', monthShort(board.season.end))}</p>
        </>
      )}

      {board.top.length > 0 && (
        <>
          <h3 className="score-h">{tr('Destaques do mês')}</h3>
          <ul className="score-top">
            {board.top.map((t, i) => (
              <li key={t.id}><span aria-hidden="true">{MEDALS[i]}</span> <Avatar name={t.name} profileImage={t.profileImage} size={28} /> <span className="truncate">{t.name}</span> <strong>{t.points}</strong></li>
            ))}
          </ul>
        </>
      )}

      <h3 className="score-h">{tr('Como ganhar pontos')}</h3>
      <ul className="score-rules">
        {board.rules.map(r => (
          <li key={r.label}><span>{r.label}</span><strong>{r.maxPoints ? tr('+{0} a {1}', r.minPoints || 1, r.points) : `+${r.points}`}</strong><span className="faint">{r.maxPoints ? tr('até {0} pontos por dia', r.maxPoints) : r.shared ? tr('até {0}× por dia, somando comentários e orações', r.cap) : tr('até {0}× por dia', r.cap)}</span></li>
        ))}
      </ul>
      <p className="form-hint">{tr('O placar do mês zera todo dia 1; os pontos continuam no Campeonato do ano. {0}', board.lastChampion ? tr('Campeã de {0}: {1} ({2} pontos).', monthName(board.lastChampion.month), board.lastChampion.name, board.lastChampion.points) : '')}</p>
      {(user?.role === 'leader' || user?.role === 'admin') && <ResetPoints />}
    </div>
  );

  if (variant === 'window') {
    return <Modal title={tr('Campeonato das igrejas · {0}', monthName(board.month))} onClose={onClose} width={520}>{details}</Modal>;
  }
  if (variant === 'full') {
    return (
      <section className="section" aria-labelledby="score-title">
        <h2 id="score-title" className="list-label">{trx('Campeonato das igrejas · {0}', monthName(board.month))}</h2>
        <div className="card score-card">{details}</div>
      </section>
    );
  }

  // Três igrejas ou mais, uma linha: as 3 primeiras; se a da pessoa ficou de fora, ela entra no lugar da terceira
  const ranked = board.churches.map((c, i) => ({ ...c, label: short[i] || c.name, position: i + 1 }));
  const own = ranked.find(c => c.id === mine);
  const line = own && own.position > 3 ? [...ranked.slice(0, 2), own] : ranked.slice(0, 3);

  return (
    <>
      {duel || <button type="button" className="scoreline" onClick={() => setOpen(true)} aria-label={summary}>
        <Icon name="award" size={18} />
        <span className="scoreline-list">
          {line.map(c => (
            <span key={c.id} className={`scoreline-item${c.id === leader ? ' is-leader' : ''}${c.id === mine ? ' is-mine' : ''}`}>
              <span className="scoreline-pos">{place(c.position)}</span>
              <span className="scoreline-name">{c.label}</span>
              <strong>{c.points}</strong>
            </span>
          ))}
        </span>
        <Icon name="chevron-right" size={16} />
      </button>}
      {open && (
        <Modal title={tr('Campeonato das igrejas · {0}', monthName(board.month))} onClose={() => setOpen(false)} width={520}>
          {details}
        </Modal>
      )}
    </>
  );
};

export default Scoreboard;
