import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import Icon from '../components/Icon';
import { plural } from '../lib/format';
import { tr, trx } from '../lib/i18n';

// Quiz da Bíblia: 5 níveis, 10 perguntas por rodada, 8 acertos liberam o próximo.
// O celular nunca recebe a resposta antes de responder; o tempo conta no servidor.
interface Level { level: number; name: string; seconds: number; about: string; unlocked: boolean; passed: boolean; best: number | null; questions: number; pointsEach: number }
interface Status { levels: Level[]; unlocked: number; round: number; pass: number; pointsToday: number; maxToday: number; scoring: boolean }
interface Question { roundId: string; level: number; index: number; total: number; correct: number; text: string; options: string[]; seconds: number; remainingMs: number }
interface Summary { level: number; levelName: string; correct: number; total: number; passed: boolean; points: number; unlockedNext: { level: number; name: string } | null; completedAll: boolean; pointsToday: number; maxToday: number }
interface Answer { ok: boolean; timeout: boolean; chosen: number | null; correctChoice: number; answer: string; note: string | null; verse: { ref: string; text: string } | null; gained: number; index: number; total: number; correct: number; finished: boolean; summary?: Summary }

const LETTERS = ['A', 'B', 'C', 'D'];

const BibleQuiz = () => {
  const navigate = useNavigate();
  const [status, setStatus] = useState<Status | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(0);
  const deadline = useRef(0);
  const sent = useRef(false);
  const feedbackRef = useRef<HTMLElement | null>(null);

  const loadStatus = useCallback(() => {
    setError(null);
    api.getQuiz().then((res: any) => setStatus(res.data)).catch((err: any) => setError(err.message || tr('Não foi possível abrir o quiz')));
  }, []);
  useEffect(loadStatus, [loadStatus]);

  const show = (q: Question) => {
    sent.current = false;
    deadline.current = Date.now() + q.remainingMs;
    setLeft(q.remainingMs);
    setAnswer(null);
    setQuestion(q);
  };

  const start = async (level: number) => {
    setBusy(true); setError(null); setSummary(null);
    try { show((await api.startQuiz(level)).data); } catch (err: any) { setError(err.message || tr('Não foi possível começar')); } finally { setBusy(false); }
  };

  const reply = useCallback(async (choice: number | null) => {
    if (!question || sent.current) return;
    sent.current = true;
    setBusy(true);
    try {
      const res: Answer = (await api.answerQuiz(question.roundId, choice)).data;
      setAnswer(res);
      if (!res.ok && navigator.vibrate) navigator.vibrate(60);
    } catch (err: any) {
      setError(err.message || tr('Não foi possível enviar a resposta'));
    } finally {
      setBusy(false);
    }
  }, [question]);

  // Depois de responder, a tela desce até o versículo e o botão da próxima
  useEffect(() => {
    if (answer) window.setTimeout(() => feedbackRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60);
  }, [answer]);

  // Relógio da pergunta: quando zera, manda "sem resposta" (o servidor também confere o tempo)
  useEffect(() => {
    if (!question || answer) return undefined;
    const timer = window.setInterval(() => {
      const ms = Math.max(0, deadline.current - Date.now());
      setLeft(ms);
      if (ms === 0) { window.clearInterval(timer); reply(null); }
    }, 100);
    return () => window.clearInterval(timer);
  }, [question, answer, reply]);

  const nextQuestion = async () => {
    if (!question || !answer) return;
    if (answer.finished) {
      setSummary(answer.summary || null);
      setQuestion(null); setAnswer(null);
      loadStatus();
      return;
    }
    setBusy(true);
    try { show((await api.getQuizQuestion(question.roundId)).data); } catch (err: any) { setError(err.message || tr('Não foi possível abrir a próxima pergunta')); } finally { setBusy(false); }
  };

  const leave = () => {
    if (question && !answer?.finished && !window.confirm(tr('Sair agora encerra esta rodada. Os pontos que você já ganhou ficam. Sair?'))) return;
    setQuestion(null); setAnswer(null); setSummary(null);
    loadStatus();
  };

  /* ─── Jogando ─────────────────────────────────────────────── */
  if (question) {
    const level = status?.levels.find(l => l.level === question.level);
    const pct = Math.max(0, Math.min(100, (left / (question.seconds * 1000)) * 100));
    const secs = Math.ceil(left / 1000);
    return (
      <div className="page is-narrow quiz-page">
        <div className="quiz-top">
          <button type="button" className="ghost-btn" style={{ paddingLeft: 0 }} onClick={leave}><Icon name="close" size={18} /> {tr('Sair##rodada')}</button>
          <span className={`quiz-level-chip is-l${question.level}`}>{level?.name || tr('Nível {0}', question.level)}</span>
          <span className="quiz-score" aria-label={tr('Acertos')}>{answer ? answer.correct : question.correct} <Icon name="check" size={14} /></span>
        </div>
        <div className="quiz-progress" aria-label={tr('Pergunta {0} de {1}', question.index + 1, question.total)}>
          {Array.from({ length: question.total }, (_, i) => (
            <span key={i} className={i < question.index ? 'is-done' : i === question.index ? 'is-now' : ''} />
          ))}
        </div>

        <section className="card quiz-card">
          <div className="quiz-meta">
            <span>{tr('Pergunta {0} de {1}', question.index + 1, question.total)}</span>
            {!answer && <span className={`quiz-secs${secs <= 5 ? ' is-low' : ''}`}><Icon name="clock" size={14} /> {secs}s</span>}
          </div>
          {!answer && <div className="quiz-timer"><span className={secs <= 5 ? 'is-low' : ''} style={{ width: `${pct}%` }} /></div>}
          <h2 className="quiz-question">{question.text}</h2>
          <ul className="quiz-options">
            {question.options.map((o, i) => {
              const state = !answer ? '' : i === answer.correctChoice ? ' is-right' : i === answer.chosen ? ' is-wrong' : ' is-off';
              return (
                <li key={i}>
                  <button type="button" className={`quiz-option${state}`} disabled={!!answer || busy} onClick={() => reply(i)}>
                    <span className="quiz-letter" aria-hidden="true">{LETTERS[i]}</span>
                    <span>{o}</span>
                    {answer && i === answer.correctChoice && <Icon name="check" size={18} />}
                    {answer && i === answer.chosen && i !== answer.correctChoice && <Icon name="close" size={18} />}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {answer && (
          <section ref={feedbackRef} className={`card quiz-feedback ${answer.ok ? 'is-ok' : 'is-bad'}`} aria-live="polite">
            <strong className="quiz-verdict">
              {answer.ok ? tr('Certo!{0}', answer.gained ? ` +${plural(answer.gained, tr('ponto'), tr('pontos'))}` : '') : answer.timeout ? tr('O tempo acabou') : tr('Não foi dessa vez')}
            </strong>
            {!answer.ok && <span className="quiz-right-answer">{trx('Resposta certa: {0}', answer.answer)}</span>}
            {answer.ok && !answer.gained && status?.scoring && <span className="muted">{trx('Você já fez os {0} pontos do quiz hoje. Agora é treino.', status.maxToday)}</span>}
            {answer.verse && (
              <blockquote className="quiz-verse">
                <p>{answer.verse.text}</p>
                <cite>{answer.verse.ref}</cite>
              </blockquote>
            )}
            {answer.note && <p className="quiz-note">{answer.note}</p>}
            <button type="button" className="uk-button uk-button-primary quiz-next" disabled={busy} onClick={nextQuestion}>
              {answer.finished ? tr('Ver resultado') : tr('Próxima pergunta')} <Icon name="arrow-right" size={18} />
            </button>
          </section>
        )}
        {error && <p className="form-error">{error}</p>}
      </div>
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
          <strong className="quiz-result-score">{trx('{0} de {1}', summary.correct, summary.total)}</strong>
          <p className="quiz-result-msg">
            {summary.completedAll ? tr('Você venceu o nível Ultra difícil. Isso é para poucos!')
              : next ? tr('Muito bem! Nível {0} liberado.', next.name)
                : summary.passed ? tr('Muito bem! Você passou neste nível de novo.')
                  : tr('Faltou pouco. Acerte {0} para liberar o próximo nível.', status?.pass || 8)}
          </p>
          {status?.scoring !== false && (
            <span className="quiz-result-points">{trx('+{0} pontos nesta rodada · {1} de {2} hoje', summary.points, summary.pointsToday, summary.maxToday)}</span>
          )}
          <div className="quiz-result-actions">
            {next && <button type="button" className="uk-button uk-button-primary" disabled={busy} onClick={() => start(next.level)}>{tr('Jogar o nível {0}', next.name)}</button>}
            <button type="button" className={`uk-button ${next ? 'uk-button-default' : 'uk-button-primary'}`} disabled={busy} onClick={() => start(summary.level)}>{tr('Jogar de novo')}</button>
            <button type="button" className="ghost-btn" onClick={() => setSummary(null)}>{tr('Ver os níveis')}</button>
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
        <Icon name="arrow-left" size={18} /> {tr('Voltar aos jogos')}
      </button>
      <h1 className="page-title">{tr('Quiz da Bíblia')}</h1>
      <p className="games-subtitle">{tr('Rodadas de 10 perguntas. Acerte 8 para liberar o próximo nível. Depois de cada resposta, aparece o versículo.')}</p>

      {error && !status ? (
        <div className="card empty-state"><p>{error}</p><button type="button" className="uk-button uk-button-default" onClick={loadStatus}>{tr('Tentar de novo')}</button></div>
      ) : !status ? (
        <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>
      ) : (
        <>
          {status.scoring ? (
            <section className="card quiz-today" aria-label={tr('Pontos do quiz hoje')}>
              <div><strong>{status.pointsToday}</strong> {trx('de {0} pontos hoje', status.maxToday)}</div>
              <div className="quiz-today-bar"><span style={{ width: `${Math.min(100, (status.pointsToday / status.maxToday) * 100)}%` }} /></div>
              <span className="muted">{status.pointsToday >= status.maxToday ? tr('Você já fez o máximo de hoje. Pode continuar jogando para treinar.') : tr('Cada acerto vale o número do nível e soma para a sua igreja.')}</span>
            </section>
          ) : (
            <section className="card quiz-today"><span className="muted">{tr('Escolha a sua igreja no perfil para os acertos valerem pontos no placar.')}</span></section>
          )}

          <ul className="quiz-levels">
            {status.levels.map(l => (
              <li key={l.level}>
                <div className={`card quiz-level${l.unlocked ? '' : ' is-locked'}`}>
                  <span className={`quiz-level-num is-l${l.level}`} aria-hidden="true">{l.unlocked ? l.level : <Icon name="lock" size={18} />}</span>
                  <div className="quiz-level-body">
                    <strong>{l.name} {l.passed && <span className="quiz-level-ok" title={tr('Nível vencido')}><Icon name="check" size={14} /></span>}</strong>
                    <span className="muted">{l.about}</span>
                    <span className="quiz-level-facts">
                      {trx('{0}s por pergunta · +{1} por acerto{2}', l.seconds, l.pointsEach, l.best !== null ? tr(' · recorde {0}/10', l.best) : '')}
                    </span>
                    {!l.unlocked && <span className="quiz-level-lock">{trx('Acerte {0} de {1} no nível anterior para liberar', status.pass, status.round)}</span>}
                  </div>
                  <button type="button" className="uk-button uk-button-primary uk-button-small" disabled={!l.unlocked || busy} onClick={() => start(l.level)}>
                    {tr('Jogar')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {error && <p className="form-error">{error}</p>}
          <p className="form-hint quiz-credit">{tr('Versículos da Bíblia Livre (licença CC BY 3.0 BR).')}</p>
        </>
      )}
    </div>
  );
};

export default BibleQuiz;
