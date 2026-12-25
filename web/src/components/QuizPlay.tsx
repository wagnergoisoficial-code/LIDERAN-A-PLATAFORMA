import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import Icon from './Icon';

// A tela de jogar do Quiz da Bíblia, usada pelo Quiz e pelo Duelo.
// O celular nunca recebe a resposta antes de responder; o tempo conta no servidor.
export interface QuizQuestion { roundId: string; duelId?: string | null; level: number; index: number; total: number; correct: number; text: string; options: string[]; seconds: number; remainingMs: number }
export interface QuizAnswer { ok: boolean; timeout: boolean; chosen: number | null; correctChoice: number; answer: string; note: string | null; verse: { ref: string; text: string } | null; gained: number; index: number; total: number; correct: number; finished: boolean; summary?: any; duel?: any }

const LETTERS = ['A', 'B', 'C', 'D'];

interface Props {
  question: QuizQuestion;
  levelName: string;
  duel?: boolean;
  maxToday?: number;     // no Quiz: quando o acerto já não dá ponto (teto do dia)
  scoring?: boolean;
  onFinished: (answer: QuizAnswer) => void;
  onLeave: () => void;
}

const QuizPlay: React.FC<Props> = ({ question: first, levelName, duel = false, maxToday = 20, scoring = true, onFinished, onLeave }) => {
  const [question, setQuestion] = useState<QuizQuestion>(first);
  const [answer, setAnswer] = useState<QuizAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(first.remainingMs);
  const deadline = useRef(Date.now() + first.remainingMs);
  const sent = useRef(false);
  const feedbackRef = useRef<HTMLElement | null>(null);

  const show = (q: QuizQuestion) => {
    sent.current = false;
    deadline.current = Date.now() + q.remainingMs;
    setLeft(q.remainingMs);
    setAnswer(null);
    setQuestion(q);
  };

  const reply = useCallback(async (choice: number | null) => {
    if (sent.current) return;
    sent.current = true;
    setBusy(true);
    try {
      const res: QuizAnswer = (await api.answerQuiz(question.roundId, choice)).data;
      setAnswer(res);
      if (!res.ok && navigator.vibrate) navigator.vibrate(60);
    } catch (err: any) {
      setError(err.message || 'Não foi possível enviar a resposta');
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
    if (answer) return undefined;
    const timer = window.setInterval(() => {
      const ms = Math.max(0, deadline.current - Date.now());
      setLeft(ms);
      if (ms === 0) { window.clearInterval(timer); reply(null); }
    }, 100);
    return () => window.clearInterval(timer);
  }, [question, answer, reply]);

  const next = async () => {
    if (!answer) return;
    if (answer.finished) { onFinished(answer); return; }
    setBusy(true);
    try { show((await api.getQuizQuestion(question.roundId)).data); } catch (err: any) { setError(err.message || 'Não foi possível abrir a próxima pergunta'); } finally { setBusy(false); }
  };

  const leave = () => {
    const msg = duel
      ? 'Você pode voltar depois e continuar o duelo, mas o tempo da pergunta continua correndo. Sair?'
      : 'Sair agora encerra esta rodada. Os pontos que você já ganhou ficam. Sair?';
    if (!answer?.finished && !window.confirm(msg)) return;
    onLeave();
  };

  const pct = Math.max(0, Math.min(100, (left / (question.seconds * 1000)) * 100));
  const secs = Math.ceil(left / 1000);
  return (
    <div className="page is-narrow quiz-page">
      <div className="quiz-top">
        <button type="button" className="ghost-btn" style={{ paddingLeft: 0 }} onClick={leave}><Icon name="close" size={18} /> Sair</button>
        <span className={`quiz-level-chip is-l${question.level}`}>{duel ? `Duelo · ${levelName}` : levelName}</span>
        <span className="quiz-score" aria-label="Acertos">{answer ? answer.correct : question.correct} <Icon name="check" size={14} /></span>
      </div>
      <div className="quiz-progress" aria-label={`Pergunta ${question.index + 1} de ${question.total}`}>
        {Array.from({ length: question.total }, (_, i) => (
          <span key={i} className={i < question.index ? 'is-done' : i === question.index ? 'is-now' : ''} />
        ))}
      </div>

      <section className="card quiz-card">
        <div className="quiz-meta">
          <span>Pergunta {question.index + 1} de {question.total}</span>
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
            {answer.ok ? `Certo!${answer.gained ? ` +${answer.gained} ${answer.gained === 1 ? 'ponto' : 'pontos'}` : ''}` : answer.timeout ? 'O tempo acabou' : 'Não foi dessa vez'}
          </strong>
          {!answer.ok && <span className="quiz-right-answer">Resposta certa: {answer.answer}</span>}
          {!duel && answer.ok && !answer.gained && scoring && <span className="muted">Você já fez os {maxToday} pontos do quiz hoje. Agora é treino.</span>}
          {answer.verse && (
            <blockquote className="quiz-verse">
              <p>{answer.verse.text}</p>
              <cite>{answer.verse.ref}</cite>
            </blockquote>
          )}
          {answer.note && <p className="quiz-note">{answer.note}</p>}
          <button type="button" className="uk-button uk-button-primary quiz-next" disabled={busy} onClick={next}>
            {answer.finished ? 'Ver resultado' : 'Próxima pergunta'} <Icon name="arrow-right" size={18} />
          </button>
        </section>
      )}
      {error && <p className="form-error">{error}</p>}
    </div>
  );
};

export default QuizPlay;
