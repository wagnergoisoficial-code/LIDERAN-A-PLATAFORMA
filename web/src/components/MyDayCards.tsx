import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api';
import { devotionalOpened, markDevotionalOpened } from '../lib/feedViews';
import { useFlame, MissionDialog } from './Flame';
import { DailyQuestion, DailyQuestionCard } from './Engage';
import type { Devotional } from './FeedCards';
import Icon, { IconName } from './Icon';
import Modal from './Modal';
import { tr } from '../lib/i18n';

// "Meu dia" no topo do feed: só o que ainda falta HOJE para esta pessoa (Chama Viva, pergunta do dia e devocional).
// Cada cartão some quando ela faz; com tudo feito, fica só a linha "Tudo feito hoje". Não dá pontos novos: só leva ao que já existe.

/** A pergunta de hoje (undefined enquanto não chegou), sempre atual: pode ser respondida aqui, no feed ou na missão da Chama Viva. */
const useTodayQuestion = () => {
  const [question, setQuestion] = useState<DailyQuestion | null | undefined>(undefined);
  const load = useCallback(() => { api.getDailyQuestion().then(res => setQuestion(res.data || null)).catch(() => {}); }, []);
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
  return question;
};

const Row: React.FC<{ icon: IconName; kind: string; title: string; text: string; action: string; onOpen: () => void }> = ({ icon, kind, title, text, action, onOpen }) => (
  <li>
    <button type="button" className={`today-card is-${kind}`} onClick={onOpen}>
      <span className="today-icon" aria-hidden="true"><Icon name={icon} size={22} /></span>
      <span className="today-text">
        <strong>{title}</strong>
        <span>{text}</span>
      </span>
      <span className="today-action">{action}</span>
    </button>
  </li>
);

interface Props {
  userId: string;
  devotionals: Devotional[];
  // Os devocionais já chegaram do servidor (sem isso, não se sabe se falta algum)
  devotionalsReady: boolean;
  // O que a pessoa já viu (do servidor); null enquanto não chegou
  seen: Set<string> | null;
  onAmen: (id: string) => void;
}

const MyDayCards: React.FC<Props> = ({ userId, devotionals, devotionalsReady, seen, onAmen }) => {
  const { state: flame, reload } = useFlame();
  const today = useTodayQuestion();
  const question = today && today.options.length > 0 && today.myAnswer === null ? today : null;
  const [open, setOpen] = useState<'flame' | 'question' | null>(null);
  const [reading, setReading] = useState<Devotional | null>(null);
  const closeMission = useCallback(() => { setOpen(null); reload(); }, [reload]);

  // Chama Viva: só para quem tem dupla ou grupo já a contar hoje e ainda não fez a sua parte
  // (grupo por completar, ou quem entrou hoje e só conta amanhã, não deve nada)
  const pair = flame?.pair;
  const flameLeft = !!pair && !pair.forming && pair.people[0]?.counts !== false && !flame!.mission.done;
  // Devocional: o mais novo que esta pessoa ainda não abriu (o que ela mesma escreveu não conta)
  const devotional = seen === null ? undefined : devotionals.find(d => d.user?.id !== userId && !d.hasLiked && !devotionalOpened(d.id, seen));
  const left = Number(flameLeft) + Number(!!question) + Number(!!devotional);

  // Nada falta: diz o que foi feito, só com tudo já carregado (nunca antes de saber) e se fez mesmo alguma coisa
  const done = left === 0 && flame && today !== undefined && devotionalsReady && seen !== null
    ? [
      ...(pair && !pair.forming && flame.mission.done ? [tr('Chama Viva')] : []),
      ...(today && today.myAnswer !== null ? [tr('Pergunta do dia')] : []),
    ]
    : [];

  const read = (d: Devotional) => { markDevotionalOpened(d.id); setReading(d); };

  return (
    <>
      {left > 0 && (
        <section className="card today-cards" aria-labelledby="today-title">
          <div className="today-head">
            <h2 id="today-title">{tr('Meu dia')}</h2>
            <span className="today-left">{left === 1 ? tr('Falta 1 coisa hoje') : tr('Faltam {0} coisas hoje', left)}</span>
            <Link className="section-link" to="/meu-dia">{tr('Ver tudo')}</Link>
          </div>
          <ul>
            {flameLeft && (
              <Row icon="fire" kind="flame" title={tr('Chama Viva')} text={tr('Missão de 1 minuto')} action={tr('Fazer')} onOpen={() => setOpen('flame')} />
            )}
            {question && (
              <Row icon="poll" kind="question" title={tr('Pergunta do dia')} text={question.question} action={tr('Responder')} onOpen={() => setOpen('question')} />
            )}
            {devotional && (
              <Row icon="book" kind="devotional" title={tr('Devocional de hoje')} text={devotional.title} action={tr('Ler')} onOpen={() => read(devotional)} />
            )}
          </ul>
        </section>
      )}
      {done.length > 0 && (
        <section className="card today-cards is-done" aria-labelledby="today-title">
          <span className="today-check" aria-hidden="true"><Icon name="check" size={18} /></span>
          <div className="today-text">
            <h2 id="today-title">{tr('Tudo feito hoje')}</h2>
            <span>{done.join(' · ')}</span>
          </div>
          <Link className="section-link" to="/meu-dia">{tr('Ver tudo')}</Link>
        </section>
      )}
      {open === 'flame' && flame && <MissionDialog state={flame} onClose={closeMission} />}
      {open === 'question' && (
        <Modal title={tr('Pergunta do dia')} hideTitle onClose={() => setOpen(null)}>
          <div className="today-question"><DailyQuestionCard /></div>
        </Modal>
      )}
      {reading && (
        <Modal title={reading.title} onClose={() => setReading(null)} footer={
          <button type="button" className="uk-button uk-button-primary" onClick={() => { if (!reading.hasLiked) onAmen(reading.id); setReading(null); }}>{tr('Amém, li')}</button>
        }>
          {reading.verse && <p className="verse">{reading.verse}</p>}
          <div className="today-devotional">{reading.content}</div>
        </Modal>
      )}
    </>
  );
};

export default MyDayCards;
