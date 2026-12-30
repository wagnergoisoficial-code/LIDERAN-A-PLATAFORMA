import React, { useCallback, useEffect, useId, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { DayTask, dayTasks, readDevotional, unreadDevotional } from '../lib/myDay';
import { useFlame, MissionDialog } from './Flame';
import { DailyQuestion, DailyQuestionCard } from './Engage';
import type { Devotional } from './FeedCards';
import Icon, { IconName } from './Icon';
import Modal from './Modal';
import { tr } from '../lib/i18n';

// "Meu dia" no feed: uma barra fina com o que já foi feito HOJE (Chama Viva, pergunta do dia e devocional).
// Um toque abre os cartões. Com tudo feito, fica só "Tudo feito hoje", discreta. Não dá pontos novos: só leva ao que já existe.

/** A pergunta de hoje (undefined enquanto não chegou), sempre atual: pode ser respondida aqui, no feed ou na missão da Chama Viva. */
const useTodayQuestion = () => {
  const [question, setQuestion] = useState<DailyQuestion | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    api.getDailyQuestion().then(res => { setQuestion(res.data || null); setFailed(false); }).catch(() => setFailed(true));
  }, []);
  useEffect(() => {
    load();
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    window.addEventListener('fourux:flame', load);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('fourux:flame', load);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);
  return { question, failed };
};

/** O devocional inteiro, com o "Amém, li" (daqui e de "Continue de onde parou"). */
export const DevotionalReader: React.FC<{ devotional: Devotional; onAmen: (id: string) => void; onClose: () => void }> = ({ devotional, onAmen, onClose }) => (
  <Modal title={devotional.title} onClose={onClose} footer={
    <button type="button" className="uk-button uk-button-primary" onClick={() => { if (!devotional.hasLiked) onAmen(devotional.id); onClose(); }}>{tr('Amém, li')}</button>
  }>
    {devotional.verse && <p className="verse">{devotional.verse}</p>}
    <div className="today-devotional">{devotional.content}</div>
  </Modal>
);

const Row: React.FC<{ icon: IconName; kind: DayTask['kind']; done: boolean; title: string; text: string; action: string; onOpen: () => void }> = ({ icon, kind, done, title, text, action, onOpen }) => (
  <li>
    <button type="button" className={`today-card is-${kind}${done ? ' is-done' : ''}`} onClick={onOpen}>
      <span className="today-icon" aria-hidden="true"><Icon name={done ? 'check' : icon} size={22} /></span>
      <span className="today-text">
        <strong>{title}</strong>
        <span>{text}</span>
      </span>
      <span className="today-action">{done ? tr('Feito') : action}</span>
    </button>
  </li>
);

interface Props {
  userId: string;
  devotionals: Devotional[];
  // Os devocionais já chegaram do servidor (sem isso, não se sabe se falta algum)
  devotionalsReady: boolean;
  // O feed ainda está na primeira carga: espera por ela, para a contagem não mudar à vista
  loading: boolean;
  // O que a pessoa já viu (do servidor); null enquanto não chegou
  seen: Set<string> | null;
  onOpened: (id: string) => void;
  onAmen: (id: string) => void;
}

const MyDayCards: React.FC<Props> = ({ userId, devotionals, devotionalsReady, loading, seen, onOpened, onAmen }) => {
  const navigate = useNavigate();
  const { state: flame, failed: flameFailed, reload } = useFlame();
  const { question, failed: questionFailed } = useTodayQuestion();
  const [expanded, setExpanded] = useState(false);
  const [open, setOpen] = useState<'flame' | 'question' | null>(null);
  const [reading, setReading] = useState<Devotional | null>(null);
  const closeMission = useCallback(() => { setOpen(null); reload(); }, [reload]);
  const listId = useId();

  const unread = unreadDevotional(devotionals, userId, seen);
  const devotional = unread || readDevotional(devotionals, userId, seen);
  const tasks = dayTasks(flame, question, unread, devotional);
  const doneCount = tasks.filter(t => t.done).length;
  const allDone = tasks.length > 0 && doneCount === tasks.length;

  // Só aparece com as respostas todas (ou as que falharam já dadas por perdidas); "Tudo feito" exige mesmo todas
  const settled = !loading && (!!flame || flameFailed) && (question !== undefined || questionFailed);
  const known = !!flame && question !== undefined && devotionalsReady && seen !== null;
  const showBar = settled && tasks.length > 0 && (!allDone || known);

  // Acabou a última: os cartões recolhem e fica a linha discreta
  useEffect(() => { if (allDone) setExpanded(false); }, [allDone]);

  const read = (d: Devotional) => { onOpened(d.id); setReading(d); };
  const labels: Record<DayTask['kind'], string> = { flame: tr('Chama Viva'), question: tr('Pergunta'), devotional: tr('Devocional') };

  const row = (t: DayTask) => {
    switch (t.kind) {
      case 'flame':
        return <Row key={t.kind} icon="fire" kind={t.kind} done={t.done} title={tr('Chama Viva')} text={t.done ? tr('Missão de hoje cumprida') : tr('Missão de 1 minuto')}
          action={tr('Fazer')} onOpen={() => (t.done ? navigate('/chama') : setOpen('flame'))} />;
      case 'question':
        return <Row key={t.kind} icon="poll" kind={t.kind} done={t.done} title={tr('Pergunta do dia')} text={question!.question} action={tr('Responder')} onOpen={() => setOpen('question')} />;
      case 'devotional':
        return <Row key={t.kind} icon="book" kind={t.kind} done={t.done} title={tr('Devocional de hoje')} text={devotional!.title} action={tr('Ler')} onOpen={() => read(devotional!)} />;
    }
  };

  return (
    <>
      {showBar && (
        <section className="today" aria-label={tr('Meu dia')}>
          <button type="button" className={`today-bar${allDone ? ' is-done' : ''}`} aria-expanded={expanded} aria-controls={listId} onClick={() => setExpanded(v => !v)}>
            {allDone ? (
              <span className="today-bar-title">{tr('Tudo feito hoje')} <Icon name="check" size={16} strokeWidth={2.5} /></span>
            ) : (
              <>
                <span className="today-bar-title">{tr('Hoje: {0} de {1}', doneCount, tasks.length)}</span>
                <span className="today-marks">
                  {tasks.map(t => (
                    <span key={t.kind} className={`today-mark${t.done ? ' is-done' : ''}`}>
                      {labels[t.kind]}
                      {t.done ? <Icon name="check" size={14} strokeWidth={3} /> : <span className="today-ring" aria-hidden="true" />}
                      <span className="visually-hidden">{t.done ? tr('Feito') : tr('por fazer')}</span>
                    </span>
                  ))}
                </span>
              </>
            )}
            <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={16} />
            {!allDone && <span className="today-progress" aria-hidden="true"><span style={{ width: `${(doneCount / tasks.length) * 100}%` }} /></span>}
          </button>
          <div id={listId} hidden={!expanded} className="card today-cards">
            <ul>{tasks.map(row)}</ul>
            <Link className="section-link" to="/meu-dia">{tr('Ver tudo')}</Link>
          </div>
        </section>
      )}
      {open === 'flame' && flame && <MissionDialog state={flame} onClose={closeMission} />}
      {open === 'question' && (
        <Modal title={tr('Pergunta do dia')} hideTitle onClose={() => setOpen(null)}>
          <div className="today-question"><DailyQuestionCard /></div>
        </Modal>
      )}
      {reading && <DevotionalReader devotional={reading} onAmen={onAmen} onClose={() => setReading(null)} />}
    </>
  );
};

export default MyDayCards;
