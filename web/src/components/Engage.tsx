import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { canOpen } from '../lib/cargos';
import { announcePoints } from './Scoreboard';
import Icon from './Icon';
import { tr, trx } from '../lib/i18n';

/* ─── Pergunta do dia ───────────────────────────────────────── */
export interface DailyQuestion {
  id: string; day: string; question: string; options: string[]; isQuiz: boolean;
  myAnswer: number | null; total: number;
  // Só depois de responder
  counts?: number[]; correctIndex?: number | null;
  verse?: { label: string; text: string } | null;
  byCongregation?: { id: string; name: string; count: number }[];
}

// "UMADBRÁS Waterbury" → "Waterbury"
const shortName = (name: string) => name.replace(/^UMADBR[AÁ]S\s+/i, '');
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Um toque para responder; depois aparecem o resultado, a resposta certa e quem mais respondeu. */
export const DailyQuestionCard = () => {
  const { user } = useAuth();
  const [q, setQ] = useState<DailyQuestion | null>(null);
  const [sending, setSending] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getDailyQuestion().then(res => setQ(res.data || null)).catch(() => setQ(null));
    // Respondida noutro cartão ("Meu dia" ou a missão da Chama Viva): este mostra logo o resultado
    const onChange = () => { api.getDailyQuestion().then(res => { if (res.data) setQ(res.data); }).catch(() => {}); };
    window.addEventListener('fourux:flame', onChange);
    return () => window.removeEventListener('fourux:flame', onChange);
  }, []);
  if (!q || !q.options.length) return null;

  const answered = q.myAnswer !== null && !!q.counts;
  const answer = async (option: number) => {
    if (sending !== null || answered) return;
    setSending(option);
    setError('');
    try {
      const res = await api.answerDailyQuestion(option);
      setQ(res.data);
      if (res.data?.points) announcePoints();
      // Chama Viva: a pergunta é metade da missão do dia
      window.dispatchEvent(new Event('fourux:flame'));
    } catch (err: any) {
      setError(err.message || tr('Não foi possível responder'));
    } finally {
      setSending(null);
    }
  };

  const total = answered ? q.counts!.reduce((a, b) => a + b, 0) : q.total;
  const right = answered && q.isQuiz && q.correctIndex === q.myAnswer;
  const leaders = (q.byCongregation || []).filter(c => c.count > 0);

  return (
    <section className="card dq-card" aria-labelledby="dq-title">
      <div className="dq-head">
        <span className="dq-badge"><Icon name="poll" size={16} /> {tr('Pergunta do dia')}</span>
        {!answered && <span className="dq-points">{tr('+3 pontos')}</span>}
        {answered && canOpen(user, 'vertice') && <Link className="dq-manage" to="/painel/vertice/pergunta">{tr('Agendar perguntas')}</Link>}
      </div>
      <h2 id="dq-title" className="dq-question">{q.question}</h2>

      {!answered ? (
        <div className="dq-options">
          {q.options.map((option, i) => (
            <button key={i} type="button" className="dq-option" disabled={sending !== null} onClick={() => answer(i)}>
              {sending === i ? tr('Enviando…') : option}
            </button>
          ))}
          <p className="dq-note">{q.isQuiz ? tr('Pergunta de Bíblia: a resposta aparece depois.') : tr('Responda com um toque e veja o que o grupo pensa.')}</p>
        </div>
      ) : (
        <>
          {q.isQuiz && (
            <p className={`dq-verdict${right ? ' is-right' : ''}`}>
              {right ? tr('🎉 Você acertou!') : <>{trx('A resposta certa é {0}', <strong>{q.options[q.correctIndex!]}</strong>)}</>}
            </p>
          )}
          <ul className="dq-results">
            {q.options.map((option, i) => {
              const pct = total ? Math.round((q.counts![i] / total) * 100) : 0;
              const correct = q.isQuiz && q.correctIndex === i;
              return (
                <li key={i} className={`dq-result${q.myAnswer === i ? ' is-mine' : ''}${correct ? ' is-correct' : ''}`}>
                  <span className="dq-bar" style={{ width: `${pct}%` }} aria-hidden="true" />
                  <span className="dq-result-text">
                    {correct && <Icon name="check" size={16} />} {option}
                    {q.myAnswer === i && <span className="dq-you">{tr('você')}</span>}
                  </span>
                  <span className="dq-pct">{pct}%</span>
                </li>
              );
            })}
          </ul>
          {q.verse && (
            <blockquote className="dq-verse">“{q.verse.text}” <strong>{q.verse.label}</strong></blockquote>
          )}
          <p className="dq-footer">
            {plural(total, tr('jovem respondeu'), tr('jovens responderam'))}
            {leaders.length > 0 && <> · {leaders.map(c => `${shortName(c.name)} ${c.count}`).join(' · ')}</>}
          </p>
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
};

/* ─── Palavra-código da live ────────────────────────────────── */
export interface LiveCode {
  id: string; title: string | null; link: string | null; expiresAt: string; claimed: boolean; points: number;
  // Só para o Vértice e a liderança
  code?: string; claims?: number;
}

/** Aparece só enquanto a live está no ar: o jovem digita a palavra dita na live e ganha pontos. */
export const LiveCodeCard = () => {
  const { user } = useAuth();
  const [live, setLive] = useState<LiveCode | null>(null);
  const [word, setWord] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [won, setWon] = useState(0);

  const load = useCallback(() => { api.getLiveCode().then(res => setLive(res.data || null)).catch(() => {}); }, []);
  useEffect(() => {
    load();
    // Voltou para o app (por exemplo, depois do aviso da live): confere de novo
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);
  if (!live) return null;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!word.trim()) return;
    setSending(true);
    setError('');
    try {
      const res = await api.claimLiveCode(word);
      setLive(prev => (prev ? { ...prev, claimed: true } : prev));
      setWon(res.data?.points || 0);
      if (res.data?.points) announcePoints();
    } catch (err: any) {
      setError(err.message || tr('Não foi possível enviar'));
    } finally {
      setSending(false);
    }
  };

  const manager = live.code !== undefined;
  return (
    <section className="card live-card" aria-labelledby="live-title">
      <div className="live-head">
        <span className="live-dot" aria-hidden="true" />
        <h2 id="live-title">{tr('Ao vivo{0}', live.title ? `: ${live.title}` : '')}</h2>
      </div>
      {live.claimed ? (
        <p className="live-done">
          <Icon name="check" size={18} /> {won ? tr('+{0} pontos para você e para a sua igreja!', won) : tr('Você já pegou os pontos desta live.')}
        </p>
      ) : (
        <>
          <p className="live-text">{trx('Assistiu? Digite a palavra-código dita na live e ganhe {0} para a sua igreja.', <strong>{tr('+{0} pontos', live.points)}</strong>)}</p>
          <form className="live-form" onSubmit={send}>
            <label className="visually-hidden" htmlFor="live-word">{tr('Palavra-código')}</label>
            <input id="live-word" className="form-input" maxLength={40} autoComplete="off" autoCapitalize="characters"
              placeholder={tr('Palavra-código')} value={word} onChange={e => setWord(e.target.value)} />
            <button type="submit" className="uk-button uk-button-primary" disabled={sending || !word.trim()}>{sending ? '…' : tr('Enviar')}</button>
          </form>
          {error && <p className="form-error" role="alert">{error}</p>}
        </>
      )}
      <div className="live-foot">
        {live.link && (
          <a className="live-link" href={live.link} target="_blank" rel="noopener noreferrer">
            <Icon name="play-circle" size={18} /> {tr('Abrir a live no YouTube')}
          </a>
        )}
        {manager && (
          <span className="live-manager">
            {trx('Palavra: {0} · {1}', <strong>{live.code}</strong>, plural(live.claims || 0, tr('pessoa digitou'), tr('pessoas digitaram')))}
            {canOpen(user, 'vertice') && <> · <Link to="/painel/vertice/live">{tr('Gerenciar')}</Link></>}
          </span>
        )}
      </div>
    </section>
  );
};
