import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import Icon from '../components/Icon';
import QuizPlay, { QuizQuestion as Question } from '../components/QuizPlay';

// Quiz da Bíblia: 5 níveis, 10 perguntas por rodada, 8 acertos liberam o próximo.
// O celular nunca recebe a resposta antes de responder; o tempo conta no servidor.
interface Level { level: number; name: string; seconds: number; about: string; unlocked: boolean; passed: boolean; best: number | null; questions: number; pointsEach: number }
interface Status { levels: Level[]; unlocked: number; round: number; pass: number; pointsToday: number; maxToday: number; scoring: boolean }
interface Summary { level: number; levelName: string; correct: number; total: number; passed: boolean; points: number; unlockedNext: { level: number; name: string } | null; completedAll: boolean; pointsToday: number; maxToday: number }


const BibleQuiz = () => {
  const navigate = useNavigate();
  const [status, setStatus] = useState<Status | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadStatus = useCallback(() => {
    setError(null);
    api.getQuiz().then((res: any) => setStatus(res.data)).catch((err: any) => setError(err.message || 'Não foi possível abrir o quiz'));
  }, []);
  useEffect(loadStatus, [loadStatus]);

  const start = async (level: number) => {
    setBusy(true); setError(null); setSummary(null);
    try { setQuestion((await api.startQuiz(level)).data); } catch (err: any) { setError(err.message || 'Não foi possível começar'); } finally { setBusy(false); }
  };

  /* ─── Jogando ─────────────────────────────────────────────── */
  if (question) {
    const level = status?.levels.find(l => l.level === question.level);
    return (
      <QuizPlay
        key={question.roundId}
        question={question}
        levelName={level?.name || `Nível ${question.level}`}
        maxToday={status?.maxToday}
        scoring={status?.scoring}
        onFinished={(a) => { setSummary(a.summary || null); setQuestion(null); loadStatus(); }}
        onLeave={() => { setQuestion(null); setSummary(null); loadStatus(); }}
      />
    );
  }

  /* ─── Resultado ───────────────────────────────────────────── */
  if (summary) {
    const next = summary.unlockedNext;
    return (
      <div className="page is-narrow quiz-page">
        <section className={`card quiz-result ${summary.passed ? 'is-passed' : ''}`}>
          <span className="quiz-result-icon" aria-hidden="true"><Icon name={summary.passed ? 'award' : 'book'} size={34} /></span>
          <span className="muted">{summary.levelName}</span>
          <strong className="quiz-result-score">{summary.correct} de {summary.total}</strong>
          <p className="quiz-result-msg">
            {summary.completedAll ? 'Você venceu o nível Ultra difícil. Isso é para poucos!'
              : next ? `Muito bem! Nível ${next.name} liberado.`
                : summary.passed ? 'Muito bem! Você passou neste nível de novo.'
                  : `Faltou pouco. Acerte ${status?.pass || 8} para liberar o próximo nível.`}
          </p>
          {status?.scoring !== false && (
            <span className="quiz-result-points">+{summary.points} pontos nesta rodada · {summary.pointsToday} de {summary.maxToday} hoje</span>
          )}
          <div className="quiz-result-actions">
            {next && <button type="button" className="uk-button uk-button-primary" disabled={busy} onClick={() => start(next.level)}>Jogar o nível {next.name}</button>}
            <button type="button" className={`uk-button ${next ? 'uk-button-default' : 'uk-button-primary'}`} disabled={busy} onClick={() => start(summary.level)}>Jogar de novo</button>
            <button type="button" className="ghost-btn" onClick={() => setSummary(null)}>Ver os níveis</button>
          </div>
        </section>
        {error && <p className="form-error">{error}</p>}
      </div>
    );
  }

  /* ─── Níveis ──────────────────────────────────────────────── */
  return (
    <div className="page is-narrow quiz-page">
      <button type="button" className="ghost-btn" style={{ paddingLeft: 0, marginBottom: '8px' }} onClick={() => navigate('/jogos')}>
        <Icon name="arrow-left" size={18} /> Voltar aos jogos
      </button>
      <h1 className="page-title">Quiz da Bíblia</h1>
      <p className="games-subtitle">Rodadas de 10 perguntas. Acerte 8 para liberar o próximo nível. Depois de cada resposta, aparece o versículo.</p>

      {error && !status ? (
        <div className="card empty-state"><p>{error}</p><button type="button" className="uk-button uk-button-default" onClick={loadStatus}>Tentar de novo</button></div>
      ) : !status ? (
        <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>
      ) : (
        <>
          {status.scoring ? (
            <section className="card quiz-today" aria-label="Pontos do quiz hoje">
              <div><strong>{status.pointsToday}</strong> de {status.maxToday} pontos hoje</div>
              <div className="quiz-today-bar"><span style={{ width: `${Math.min(100, (status.pointsToday / status.maxToday) * 100)}%` }} /></div>
              <span className="muted">{status.pointsToday >= status.maxToday ? 'Você já fez o máximo de hoje. Pode continuar jogando para treinar.' : 'Cada acerto vale o número do nível e soma para a sua igreja.'}</span>
            </section>
          ) : (
            <section className="card quiz-today"><span className="muted">Escolha a sua igreja no perfil para os acertos valerem pontos no placar.</span></section>
          )}

          <ul className="quiz-levels">
            {status.levels.map(l => (
              <li key={l.level}>
                <div className={`card quiz-level${l.unlocked ? '' : ' is-locked'}`}>
                  <span className={`quiz-level-num is-l${l.level}`} aria-hidden="true">{l.unlocked ? l.level : <Icon name="lock" size={18} />}</span>
                  <div className="quiz-level-body">
                    <strong>{l.name} {l.passed && <span className="quiz-level-ok" title="Nível vencido"><Icon name="check" size={14} /></span>}</strong>
                    <span className="muted">{l.about}</span>
                    <span className="quiz-level-facts">
                      {l.seconds}s por pergunta · +{l.pointsEach} por acerto{l.best !== null ? ` · recorde ${l.best}/10` : ''}
                    </span>
                    {!l.unlocked && <span className="quiz-level-lock">Acerte {status.pass} de {status.round} no nível anterior para liberar</span>}
                  </div>
                  <button type="button" className="uk-button uk-button-primary uk-button-small" disabled={!l.unlocked || busy} onClick={() => start(l.level)}>
                    Jogar
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {error && <p className="form-error">{error}</p>}
          <p className="form-hint quiz-credit">Versículos da Bíblia Livre (licença CC BY 3.0 BR).</p>
        </>
      )}
    </div>
  );
};

export default BibleQuiz;
