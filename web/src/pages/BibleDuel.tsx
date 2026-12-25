import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import Avatar from '../components/Avatar';
import QuizPlay, { QuizQuestion, QuizAnswer } from '../components/QuizPlay';

// Duelo bíblico: um jovem desafia outro (de qualquer igreja); os dois respondem as mesmas 10 perguntas,
// cada um quando puder. Vence quem acertar mais (empate: quem respondeu mais rápido).
interface Person { id: string; name: string; profileImage: string | null; congregation: string | null }
interface Side { played: boolean; finished: boolean; correct: number | null; seconds: number | null }
interface Duel {
  id: string; level: number; levelName: string; status: 'pending' | 'accepted' | 'finished' | 'declined' | 'expired';
  deadline: string; createdAt: string; sentByMe: boolean; other: Person; me: Side; them: Side;
  canPlay: boolean; canDecline: boolean; result: 'won' | 'lost' | 'draw' | null; points: number;
}
interface DuelList { incoming: Duel[]; active: Duel[]; finished: Duel[]; sentToday: number; sentLimit: number; unlocked: number }

const LEVEL_NAMES = ['Fácil', 'Intermediário', 'Médio', 'Difícil', 'Ultra difícil'];

// Pendente: o prazo é para aceitar; aceito: para os dois terminarem
const timeLeft = (d: { deadline: string; status: string }) => {
  const ms = new Date(d.deadline).getTime() - Date.now();
  if (ms <= 0) return 'prazo encerrado';
  const h = Math.floor(ms / 3600000);
  const t = h >= 1 ? `${h} h` : `${Math.max(1, Math.round(ms / 60000))} min`;
  return d.status === 'pending' ? `${t} para aceitar` : `${t} para terminar`;
};
const who = (p: Person) => `${p.name}${p.congregation ? ` (${p.congregation})` : ''}`;

const BibleDuel = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const focus = params.get('d');
  const [data, setData] = useState<DuelList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState<{ duel: Duel; question: QuizQuestion } | null>(null);
  const [outcome, setOutcome] = useState<Duel | null>(null);
  const [picking, setPicking] = useState(false);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<Person | null>(null);
  const [level, setLevel] = useState(1);
  const [created, setCreated] = useState<Duel | null>(null);

  const load = useCallback(() => {
    api.getDuels().then((res: any) => { setData(res.data); setError(null); }).catch((err: any) => setError(err.message || 'Não foi possível abrir os duelos'));
  }, []);
  useEffect(load, [load]);

  // Veio pela notificação: rola até o duelo
  useEffect(() => {
    if (!focus || !data) return;
    window.setTimeout(() => document.getElementById(`duel-${focus}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150);
  }, [focus, data]);

  const openPicker = () => {
    setPicking(true); setChosen(null); setCreated(null); setSearch(''); setError(null);
    setLevel(1);
    if (!people) api.getDuelPeople().then((res: any) => setPeople(res.data || [])).catch(() => setPeople([]));
  };

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const list = people || [];
    if (!q) return list.slice(0, 60);
    return list.filter(p => `${p.name} ${p.congregation || ''}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q)).slice(0, 60);
  }, [people, search]);

  const send = async () => {
    if (!chosen) return;
    setBusy(true); setError(null);
    try {
      const res: any = await api.createDuel(chosen.id, level);
      setCreated(res.data);
      load();
    } catch (err: any) {
      setError(err.message || 'Não foi possível enviar o desafio');
    } finally {
      setBusy(false);
    }
  };

  const play = async (duel: Duel) => {
    setBusy(true); setError(null); setPicking(false); setOutcome(null);
    try {
      const res: any = await api.playDuel(duel.id);
      setPlaying({ duel, question: res.data });
    } catch (err: any) {
      setError(err.message || 'Não foi possível abrir o duelo');
      load();
    } finally {
      setBusy(false);
    }
  };

  const decline = async (duel: Duel) => {
    if (!window.confirm(`Recusar o duelo de ${duel.other.name}?`)) return;
    setBusy(true);
    try { await api.declineDuel(duel.id); load(); } catch (err: any) { setError(err.message || 'Não foi possível recusar'); } finally { setBusy(false); }
  };

  /* ─── Jogando ─────────────────────────────────────────────── */
  if (playing) {
    return (
      <QuizPlay
        key={playing.question.roundId}
        question={playing.question}
        levelName={playing.duel.levelName}
        duel
        onFinished={(a: QuizAnswer) => { setOutcome(a.duel || null); setPlaying(null); load(); }}
        onLeave={() => { setPlaying(null); load(); }}
      />
    );
  }

  /* ─── Resultado da minha parte ────────────────────────────── */
  if (outcome) {
    const done = outcome.status === 'finished';
    return (
      <div className="page is-narrow quiz-page">
        <section className={`card quiz-result ${outcome.result === 'won' ? 'is-passed' : ''}`}>
          <span className="quiz-result-icon" aria-hidden="true"><Icon name={outcome.result === 'won' ? 'award' : 'users'} size={34} /></span>
          <span className="muted">Duelo · {outcome.levelName}</span>
          {done ? (
            <>
              <strong className="quiz-result-score">{outcome.me.correct ?? 0} × {outcome.them.correct ?? 0}</strong>
              <p className="quiz-result-msg">
                {outcome.result === 'won' ? `Você venceu ${who(outcome.other)}!` : outcome.result === 'lost' ? `${who(outcome.other)} venceu desta vez.` : 'Empate!'}
              </p>
              {outcome.points > 0 && <span className="quiz-result-points">+{outcome.points} pontos para a sua igreja</span>}
            </>
          ) : (
            <>
              <strong className="quiz-result-score">{outcome.me.correct ?? 0} de 10</strong>
              <p className="quiz-result-msg">Agora é a vez de {who(outcome.other)}. Você recebe uma notificação quando o resultado sair.</p>
            </>
          )}
          <div className="quiz-result-actions">
            <button type="button" className="uk-button uk-button-primary" onClick={() => { setOutcome(null); openPicker(); }}>Desafiar outra pessoa</button>
            <button type="button" className="ghost-btn" onClick={() => setOutcome(null)}>Ver meus duelos</button>
          </div>
        </section>
      </div>
    );
  }

  const card = (d: Duel) => {
    const mine = d.me; const theirs = d.them;
    let line = '';
    if (d.status === 'finished') line = d.result === 'won' ? `Vitória ${mine.correct ?? 0} × ${theirs.correct ?? 0}` : d.result === 'lost' ? `Derrota ${mine.correct ?? 0} × ${theirs.correct ?? 0}` : `Empate ${mine.correct ?? 0} × ${theirs.correct ?? 0}`;
    else if (d.status === 'declined') line = d.sentByMe ? 'Recusou o duelo' : 'Você recusou';
    else if (d.status === 'expired') line = 'Expirou sem resposta';
    else if (!d.sentByMe && d.status === 'pending' && !mine.played) line = `Desafiou você · ${timeLeft(d)}`;
    else if (mine.finished) line = `Você fez ${mine.correct ?? 0}. Esperando ${d.other.name} ${d.status === 'pending' ? 'aceitar' : 'jogar'} · ${timeLeft(d)}`;
    else if (mine.played) line = `Você parou no meio · ${timeLeft(d)}`;
    else line = theirs.finished ? `${d.other.name} já jogou. Sua vez! · ${timeLeft(d)}` : `Sua vez · ${timeLeft(d)}`;
    const tone = d.status === 'finished' ? (d.result === 'won' ? ' is-won' : d.result === 'lost' ? ' is-lost' : '') : '';
    return (
      <li key={d.id} id={`duel-${d.id}`}>
        <div className={`card duel-card${tone}${focus === d.id ? ' is-focus' : ''}`}>
          <Avatar name={d.other.name} profileImage={d.other.profileImage} size={44} />
          <div className="duel-body">
            <strong>{who(d.other)}</strong>
            <span className="duel-line">{line}</span>
            <span className="duel-meta">
              <span className={`quiz-level-chip is-l${d.level}`}>{d.levelName}</span>
              {d.points > 0 && <span className="duel-points">+{d.points} pontos</span>}
            </span>
          </div>
          {d.canPlay && (
            <div className="duel-actions">
              <button type="button" className="uk-button uk-button-primary uk-button-small" disabled={busy} onClick={() => play(d)}>
                {!d.sentByMe && d.status === 'pending' && !mine.played ? 'Aceitar' : mine.played ? 'Continuar' : 'Jogar'}
              </button>
              {d.canDecline && <button type="button" className="ghost-btn duel-decline" disabled={busy} onClick={() => decline(d)}>Recusar</button>}
            </div>
          )}
        </div>
      </li>
    );
  };

  const unlocked = data?.unlocked || 1;
  return (
    <div className="page is-narrow quiz-page duel-page">
      <button type="button" className="ghost-btn" style={{ paddingLeft: 0, marginBottom: '8px' }} onClick={() => navigate('/jogos')}>
        <Icon name="arrow-left" size={18} /> Voltar aos jogos
      </button>
      <h1 className="page-title">Duelo bíblico</h1>
      <p className="games-subtitle">Desafie alguém de qualquer igreja. Os dois respondem as mesmas 10 perguntas, cada um quando puder. Vitória +10, derrota +2.</p>

      <section className="card duel-cta">
        <button type="button" className="uk-button uk-button-primary duel-cta-btn" disabled={!data || data.sentToday >= data.sentLimit} onClick={openPicker}>
          <Icon name="users" size={18} /> Desafiar alguém
        </button>
        {data && <span className="muted">{data.sentToday} de {data.sentLimit} desafios enviados hoje · valem ponto até 5 duelos por dia</span>}
      </section>

      {error && <p className="form-error">{error}</p>}
      {!data && !error && <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>}

      {data && (
        <>
          {data.incoming.length > 0 && (
            <section className="duel-section">
              <h2 className="duel-title">Desafios para você</h2>
              <ul className="duel-list">{data.incoming.map(card)}</ul>
            </section>
          )}
          {data.active.length > 0 && (
            <section className="duel-section">
              <h2 className="duel-title">Em andamento</h2>
              <ul className="duel-list">{data.active.map(card)}</ul>
            </section>
          )}
          {data.finished.length > 0 && (
            <section className="duel-section">
              <h2 className="duel-title">Resultados</h2>
              <ul className="duel-list">{data.finished.map(card)}</ul>
            </section>
          )}
          {!data.incoming.length && !data.active.length && !data.finished.length && (
            <div className="card games-empty">
              <span className="games-empty-icon" aria-hidden="true"><Icon name="users" size={30} /></span>
              <strong>Nenhum duelo ainda</strong>
              <span className="muted">Desafie alguém e veja quem conhece mais a Bíblia.</span>
            </div>
          )}
        </>
      )}

      {picking && (
        <Modal title={created ? 'Desafio enviado' : chosen ? 'Escolha o nível' : 'Quem você quer desafiar?'} onClose={() => setPicking(false)} width={480}>
          {created ? (
            <div className="duel-sent">
              <p><strong>{who(created.other)}</strong> recebeu o desafio no celular e tem 24 horas para aceitar.</p>
              <p className="muted">Você pode jogar a sua parte agora ou depois.</p>
              <div className="quiz-result-actions">
                <button type="button" className="uk-button uk-button-primary" disabled={busy} onClick={() => play(created)}>Jogar agora</button>
                <button type="button" className="ghost-btn" onClick={() => setPicking(false)}>Jogar depois</button>
              </div>
            </div>
          ) : chosen ? (
            <div className="duel-level-pick">
              <div className="duel-chosen">
                <Avatar name={chosen.name} profileImage={chosen.profileImage} size={40} />
                <div><strong>{chosen.name}</strong>{chosen.congregation && <span className="muted"> · {chosen.congregation}</span>}</div>
                <button type="button" className="ghost-btn" onClick={() => setChosen(null)}>Trocar</button>
              </div>
              <ul className="duel-levels">
                {LEVEL_NAMES.map((name, i) => {
                  const n = i + 1; const open = n <= unlocked;
                  return (
                    <li key={n}>
                      <button type="button" className={`duel-level is-l${n}${level === n ? ' is-on' : ''}`} disabled={!open} aria-pressed={level === n} onClick={() => setLevel(n)}>
                        <span className="duel-level-num">{open ? n : <Icon name="lock" size={14} />}</span>
                        {name}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="form-hint">Você só pode desafiar num nível que já liberou no Quiz da Bíblia.</p>
              {error && <p className="form-error">{error}</p>}
              <button type="button" className="uk-button uk-button-primary duel-cta-btn" disabled={busy} onClick={send}>Enviar desafio</button>
            </div>
          ) : (
            <div className="duel-people">
              <input className="uk-input" type="search" placeholder="Buscar pelo nome ou igreja" value={search} onChange={e => setSearch(e.target.value)} data-autofocus />
              {!people ? <div className="loading-block"><span uk-spinner="ratio: 0.7"></span></div> : (
                <ul className="duel-people-list">
                  {shown.map(p => (
                    <li key={p.id}>
                      <button type="button" className="duel-person" onClick={() => setChosen(p)}>
                        <Avatar name={p.name} profileImage={p.profileImage} size={36} />
                        <span><strong>{p.name}</strong>{p.congregation && <span className="muted">{p.congregation}</span>}</span>
                      </button>
                    </li>
                  ))}
                  {!shown.length && <li className="muted duel-none">Ninguém encontrado</li>}
                </ul>
              )}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
};

export default BibleDuel;
