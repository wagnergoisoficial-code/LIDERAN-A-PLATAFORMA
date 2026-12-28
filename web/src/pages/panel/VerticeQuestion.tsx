import React, { useEffect, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../../services/api';
import PageHeader from '../../components/PageHeader';
import Icon from '../../components/Icon';
import { tr, LOCALE } from '../../lib/i18n';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

interface Managed { id: string; day: string; question: string; options: string[]; answerIndex: number | null; isAuto: boolean; answers: number }

const DAY_MS = 24 * 60 * 60 * 1000;
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const dayLabel = (day: string, today: string) => {
  if (day === today) return tr('Hoje');
  if (day === addDays(today, 1)) return tr('Amanhã');
  return new Date(`${day}T12:00:00Z`).toLocaleDateString(LOCALE, { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' });
};

/** Vértice: agenda a pergunta do dia. Sem pergunta agendada, a Fourux usa uma do banco (Bíblia e grupo). */
const VerticeQuestion = () => {
  const [list, setList] = useState<{ today: string; questions: Managed[] } | null>(null);
  const [day, setDay] = useState('');
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [quiz, setQuiz] = useState(false);
  const [answerIndex, setAnswerIndex] = useState(0);
  const [saving, setSaving] = useState(false);

  const load = () => api.getScheduledQuestions().then(res => {
    setList(res.data);
    setDay(d => d || addDays(res.data.today, 1));
  }).catch((err: any) => notify(err.message || tr('Não foi possível carregar')));
  useEffect(() => { load(); }, []);

  const filled = options.map(o => o.trim()).filter(Boolean);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      // A resposta certa conta só entre as respostas preenchidas
      const kept = options.map((o, i) => ({ o: o.trim(), i })).filter(x => x.o);
      const correct = quiz ? kept.findIndex(x => x.i === answerIndex) : -1;
      if (quiz && correct < 0) throw new Error(tr('Marque qual é a resposta certa'));
      const res = await api.scheduleDailyQuestion({ day, question: question.trim(), options: kept.map(x => x.o), answerIndex: quiz ? correct : null });
      notify(res.message || tr('Pergunta agendada'), 'success');
      setQuestion('');
      setOptions(['', '']);
      setQuiz(false);
      setAnswerIndex(0);
      setDay(addDays(day, 1));
      load();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível agendar'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (q: Managed) => {
    if (!confirm(tr('Apagar esta pergunta? No dia dela entra uma pergunta do banco.'))) return;
    try {
      await api.deleteDailyQuestion(q.id);
      load();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível apagar'));
    }
  };

  const setOption = (i: number, value: string) => setOptions(prev => prev.map((o, j) => (j === i ? value : o)));

  return (
    <div>
      <PageHeader title={tr('Pergunta do dia')} subtitle={tr('Os jovens respondem com um toque e ganham 3 pontos. Dia sem pergunta agendada: a Fourux escolhe uma do banco (Bíblia e grupo).')} />

      {!list ? (
        <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>
      ) : (
        <>
          <h2 className="list-label">{tr('Próximas perguntas')}</h2>
          <ul className="dq-admin-list">
            {list.questions.map(q => (
              <li key={q.id} className="card dq-admin-item">
                <div className="dq-admin-top">
                  <span className="dq-admin-day">{dayLabel(q.day, list.today)}</span>
                  <span className="dq-admin-tag">{q.isAuto ? tr('Do banco') : tr('Do Vértice')}</span>
                  {q.answers > 0 && <span className="dq-admin-tag">{q.answers} {q.answers === 1 ? tr('resposta') : tr('respostas')}</span>}
                  {!q.isAuto && q.answers === 0 && (
                    <button type="button" className="icon-btn" aria-label={tr('Apagar pergunta')} onClick={() => remove(q)}><Icon name="trash" size={18} /></button>
                  )}
                </div>
                <p className="dq-admin-q">{q.question}</p>
                <p className="dq-admin-options">
                  {q.options.map((o, i) => <span key={i} className={q.answerIndex === i ? 'is-correct' : ''}>{q.answerIndex === i && '✓ '}{o}</span>)}
                </p>
              </li>
            ))}
          </ul>

          <form className="card idea-form" onSubmit={save}>
            <h2 className="list-label" style={{ marginTop: 0 }}>{tr('Agendar uma pergunta')}</h2>
            <label className="form-label" htmlFor="dq-day">{tr('Dia')}</label>
            <input id="dq-day" type="date" className="form-input" required value={day} min={list.today} max={addDays(list.today, 30)}
              onChange={e => setDay(e.target.value)} />
            <label className="form-label" htmlFor="dq-q" style={{ marginTop: '12px' }}>{tr('Pergunta')}</label>
            <input id="dq-q" className="form-input" maxLength={160} required value={question} onChange={e => setQuestion(e.target.value)}
              placeholder={tr('Ex.: Qual louvor marcou o seu ano?')} />
            <p className="form-label" style={{ marginTop: '12px' }}>{tr('Respostas (de 2 a 4)')}</p>
            <div className="dq-admin-inputs">
              {options.map((o, i) => (
                <div key={i} className="dq-admin-option">
                  {quiz && (
                    <input type="radio" name="dq-correct" aria-label={tr('A resposta {0} é a certa', i + 1)} checked={answerIndex === i} onChange={() => setAnswerIndex(i)} />
                  )}
                  <input className="form-input" maxLength={60} value={o} onChange={e => setOption(i, e.target.value)} placeholder={tr('Resposta {0}', i + 1)} aria-label={tr('Resposta {0}', i + 1)} />
                  {options.length > 2 && (
                    <button type="button" className="icon-btn" aria-label={tr('Tirar a resposta {0}', i + 1)} onClick={() => {
                      setOptions(prev => prev.filter((_, j) => j !== i));
                      setAnswerIndex(a => (a === i ? 0 : a > i ? a - 1 : a));
                    }}><Icon name="close" size={18} /></button>
                  )}
                </div>
              ))}
            </div>
            {options.length < 4 && (
              <button type="button" className="ghost-btn" style={{ paddingLeft: 0 }} onClick={() => setOptions(prev => [...prev, ''])}><Icon name="plus" size={18} /> {tr('Outra resposta')}</button>
            )}
            <label className="prophetic-verse-toggle">
              <input type="checkbox" checked={quiz} onChange={e => setQuiz(e.target.checked)} /> {tr('Tem resposta certa (pergunta de Bíblia)')}
            </label>
            {quiz && <p className="form-hint">{tr('Marque a bolinha da resposta certa. Ela só aparece para o jovem depois que ele responder.')}</p>}
            <div className="form-btn-row">
              <button type="submit" className="form-btn primary" disabled={saving || question.trim().length < 5 || filled.length < 2 || !day}>
                {saving ? tr('Agendando…') : tr('Agendar pergunta')}
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
};

export default VerticeQuestion;
