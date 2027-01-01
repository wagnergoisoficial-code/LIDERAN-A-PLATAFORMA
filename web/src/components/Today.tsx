import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { dayTasks, DayTask, readDevotional, unreadDevotional } from '../lib/myDay';
import { findBook, loadReadingLang, nameWithChapter, placeToContinue } from '../lib/bible';
import type { Place } from '../lib/plan';
import { FlameTile } from './Flame';
import { ChallengeCard } from './Challenge';
import { DailyQuestion, DailyQuestionCard } from './Engage';
import { POINTS_EVENT } from './Scoreboard';
import type { Devotional } from './FeedCards';
import Icon, { IconName } from './Icon';
import Modal from './Modal';
import { tr } from '../lib/i18n';

// "Hoje", no topo do feed: tudo o que se faz todo dia, sempre no mesmo lugar e a um toque. Em cima, a Chama Viva e o
// Desafio do dia; embaixo, a pergunta, a Bíblia, o Quiz e o devocional. Não dá pontos novos: só leva ao que já existe.

/** A pergunta de hoje (undefined enquanto não chegou), sempre atual: também pode ser respondida na missão da Chama Viva. */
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

/** O que já deu pontos hoje ("biblia", "quiz"…), que é como se sabe que foi feito, quantos pontos foram e, no plano de leitura, o próximo capítulo. */
const usePointsToday = () => {
  const [today, setToday] = useState<{ done: Set<string>; total: number; reading: Place | null }>({ done: new Set(), total: 0, reading: null });
  useEffect(() => {
    const load = () => {
      api.getMyDay().then(res => setToday({ done: new Set((res.data?.done || []).map((d: { key: string }) => d.key)), total: res.data?.total || 0, reading: res.data?.reading || null })).catch(() => {});
    };
    load();
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    window.addEventListener(POINTS_EVENT, load);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener(POINTS_EVENT, load);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  return today;
};

/** O devocional inteiro, com o "Amém, li". */
const DevotionalReader: React.FC<{ devotional: Devotional; onAmen: (id: string) => void; onClose: () => void }> = ({ devotional, onAmen, onClose }) => (
  <Modal title={devotional.title} onClose={onClose} footer={
    <button type="button" className="uk-button uk-button-primary" onClick={() => { if (!devotional.hasLiked) onAmen(devotional.id); onClose(); }}>{tr('Amém, li')}</button>
  }>
    {devotional.verse && <p className="verse">{devotional.verse}</p>}
    <div className="today-devotional">{devotional.content}</div>
  </Modal>
);

interface Props {
  userId: string;
  // A Chama Viva, o desafio e os pontos são dos jovens; a administração só vê os botões
  youth: boolean;
  devotionals: Devotional[];
  // O que a pessoa já viu (do servidor); null enquanto não chegou
  seen: Set<string> | null;
  onOpened: (id: string) => void;
  onAmen: (id: string) => void;
}

const Today: React.FC<Props> = ({ userId, youth, devotionals, seen, onOpened, onAmen }) => {
  const navigate = useNavigate();
  const question = useTodayQuestion();
  const { done, total, reading: planned } = usePointsToday();
  // No plano de leitura, o capítulo do plano; sem plano, o que ficou a meio neste aparelho
  const [stopped] = useState(placeToContinue);
  const place = planned || stopped;
  const [asking, setAsking] = useState(false);
  const [reading, setReading] = useState<Devotional | null>(null);

  const unread = unreadDevotional(devotionals, userId, seen);
  const devotional = unread || readDevotional(devotionals, userId, seen);
  const book = place && findBook(place.book, loadReadingLang());

  const tile = (t: DayTask): { icon: IconName; label: string; hint: string; open: () => void } => {
    switch (t.kind) {
      case 'question': return { icon: 'poll', label: tr('Pergunta'), hint: t.done ? tr('Respondida') : tr('+3 pontos'), open: () => setAsking(true) };
      case 'bible': return {
        icon: 'book', label: tr('Bíblia'), hint: place && book ? `${nameWithChapter(book.name)} ${place.chapter}` : tr('Comece a ler'),
        open: () => navigate(place && book ? `/biblia/${place.book}/${place.chapter}` : '/biblia'),
      };
      case 'quiz': return { icon: 'gamepad', label: tr('Quiz'), hint: t.done ? tr('Já jogou') : tr('Até +20'), open: () => navigate('/jogos/quiz') };
      case 'devotional': return { icon: 'praying', label: tr('Devocional'), hint: t.done ? tr('Lido') : tr('Novo'), open: () => { onOpened(devotional!.id); setReading(devotional!); } };
    }
  };

  return (
    <section className="today" aria-labelledby="today-title">
      <div className="today-head">
        <h2 id="today-title">{tr('Hoje')}</h2>
        {youth && <Link to="/meu-dia">{total ? tr('Meu dia · +{0}', total) : tr('Meu dia')} <Icon name="chevron-right" size={16} /></Link>}
      </div>
      {youth && (
        <div className="today-halves">
          <FlameTile />
          <ChallengeCard />
        </div>
      )}
      <ul className="today-row">
        {dayTasks(question, unread, devotional, done).map(t => {
          const { icon, label, hint, open } = tile(t);
          return (
            <li key={t.kind}>
              <button type="button" className={`today-tile is-${t.kind}${t.done ? ' is-done' : ''}`} onClick={open}>
                <span className="today-tile-icon" aria-hidden="true"><Icon name={icon} size={22} />{t.done && <span className="today-tile-check"><Icon name="check" size={12} strokeWidth={3.5} /></span>}</span>
                <strong>{label}</strong>
                <span className="today-tile-hint">{hint}</span>
                {t.done && <span className="visually-hidden">{tr('Feito')}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {asking && (
        <Modal title={tr('Pergunta do dia')} hideTitle onClose={() => setAsking(false)}>
          <div className="today-question"><DailyQuestionCard /></div>
        </Modal>
      )}
      {reading && <DevotionalReader devotional={reading} onAmen={onAmen} onClose={() => setReading(null)} />}
    </section>
  );
};

export default Today;
