import React, { useEffect, useRef, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../services/api';
import Icon from './Icon';
import Modal from './Modal';
import { monthName } from './Scoreboard';
import { party, PARTY_COLORS } from '../lib/motion';
import { tr, LOCALE } from '../lib/i18n';

// notice: só para o líder; o aviso da festa que ele pode mandar ao celular dos jovens, com um texto para cada grupo
type Group = 'champions' | 'others';
type Notice = Record<Group, { people: number; phones: number; sent: boolean; title: string; body: string }>;
interface Champion { month: string; churches: string[]; points: number; mine: number; notice?: Notice | null }

// Lugares fixos, dos lados do texto; os que passam por trás das letras são escuros, para não atrapalhar a leitura
const BALLOONS = [
  { left: 3, time: 8, delay: 0, size: 1.05, rest: 150, color: PARTY_COLORS[0] },
  { left: 13, time: 10, delay: 3.5, size: .8, rest: 70, color: PARTY_COLORS[1] },
  { left: 23, time: 9, delay: 6.5, size: .65, rest: 205, color: '#7450ff' },
  { left: 70, time: 9.5, delay: 5, size: .65, rest: 215, color: '#3f74ff' },
  { left: 81, time: 8.5, delay: 1.5, size: .9, rest: 95, color: PARTY_COLORS[4] },
  { left: 91, time: 10.5, delay: 4.2, size: 1.1, rest: 165, color: PARTY_COLORS[5] },
];
const CONFETTI = Array.from({ length: 24 }, (_, i) => ({ left: (i * 37 + 5) % 100, time: 3.6 + ((i * 29) % 17) / 6, delay: ((i * 47) % 61) / 9, sway: (i % 2 ? 1 : -1) * (10 + (i % 4) * 8), rest: (i * 53) % 290 }));

const Trophy = () => (
  <svg className="champion-trophy" viewBox="0 0 96 88" aria-hidden="true">
    <defs>
      <linearGradient id="champion-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff3b0" /><stop offset=".45" stopColor="#ffcf33" /><stop offset="1" stopColor="#e38b06" /></linearGradient>
    </defs>
    <path d="M25 15H11v6c0 11 6.5 18 16 19M71 15h14v6c0 11-6.5 18-16 19" fill="none" stroke="url(#champion-gold)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M43.5 54h9v14h-9z" fill="#d97f04" />
    <path d="M25 6h46v23c0 16-9.5 28-23 28S25 45 25 29z" fill="url(#champion-gold)" />
    <path d="M32 66h32a5 5 0 0 1 5 5v9a3 3 0 0 1-3 3H30a3 3 0 0 1-3-3v-9a5 5 0 0 1 5-5z" fill="url(#champion-gold)" />
    <path d="M48 15l4 8.3 9.1 1.2-6.7 6.3 1.7 9L48 35.4l-8.1 4.4 1.7-9-6.7-6.3 9.1-1.2z" fill="#fff" />
    <path d="M31.5 12v17c0 6 1.5 11 4.5 15.5" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".6" />
  </svg>
);

// A festa na tela inteira sai sozinha uma vez por dia neste aparelho; depois, só no botão
const firstToday = (month: string) => {
  const key = `fourux:festa:${month}`;
  const today = new Date().toDateString();
  try {
    if (localStorage.getItem(key) === today) return false;
    localStorage.setItem(key, today);
    return true;
  } catch { return false; /* sem armazenamento */ }
};

const youths = (n: number) => `${n} ${n === 1 ? tr('jovem') : tr('jovens')}`;

/** Só para o líder: lê o que cada grupo vai receber e manda para todos, ou só para os campeões. */
const TellYouth: React.FC<{ notice: Notice; names: string }> = ({ notice, names }) => {
  const [sent, setSent] = useState({ champions: notice.champions.sent, others: notice.others.sent });
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const left = (['champions', 'others'] as Group[]).filter(g => !sent[g] && notice[g].people > 0);

  const send = async (all: boolean) => {
    if (sending) return;
    setSending(true);
    try {
      const { people } = (await api.sendChampionNotice(all)).data;
      setSent({ champions: true, others: all || sent.others });
      setOpen(false);
      UIkit.notification({ message: tr('Aviso enviado para {0}', youths(people)), status: 'success', pos: 'top-right' });
    } catch (err: any) {
      UIkit.notification({ message: err.message || tr('Não foi possível mandar o aviso'), status: 'danger', pos: 'top-right' });
    } finally {
      setSending(false);
    }
  };

  if (!left.length) return <p className="champion-told"><Icon name="check" size={18} /> {tr('Os jovens já foram avisados')}</p>;
  const total = left.reduce((n, g) => n + notice[g].people, 0);
  return (
    <div className="champion-tell">
      <button type="button" onClick={() => setOpen(true)}><Icon name="bell" size={18} /> {tr('Avisar os jovens')}</button>
      <span>{tr('Só a liderança vê este botão')}</span>
      {open && (
        <Modal title={tr('Avisar os jovens')} onClose={() => setOpen(false)} width={460} footer={(
          <div className="notice-actions">
            <button type="button" className="uk-button uk-button-primary" disabled={sending} onClick={() => void send(true)}>
              {left.length > 1 ? tr('Mandar para todos ({0})', total) : tr('Mandar ({0})', total)}
            </button>
            {left.length > 1 && (
              <button type="button" className="uk-button uk-button-default" disabled={sending} onClick={() => void send(false)}>
                {tr('Só para os campeões ({0})', notice.champions.people)}
              </button>
            )}
          </div>
        )}>
          {left.map(g => (
            <section key={g} className="notice-group">
              <h3>{g === 'champions' ? names : tr('Os outros jovens')}</h3>
              <p>{tr('{0} · o celular toca em {1}', youths(notice[g].people), notice[g].phones)}</p>
              <div className="notice-preview">
                <img src="/icons/icon-192.png?v=2" alt="" width={36} height={36} />
                <span><strong>{notice[g].title}</strong> {notice[g].body}</span>
              </div>
            </section>
          ))}
          <p className="notice-hint">{tr('Quem não ligou as notificações vê o aviso no sininho. Cada jovem recebe uma vez só.')}</p>
        </Modal>
      )}
    </div>
  );
};

/** A igreja campeã do mês que acabou: no topo do feed, com balões e confete, nos 3 primeiros dias do mês (o servidor decide). */
const ChampionCard: React.FC = () => {
  const [champ, setChamp] = useState<Champion | null>(null);
  const [inView, setInView] = useState(false);
  const card = useRef<HTMLElement>(null);

  useEffect(() => { api.getChampion().then(res => setChamp(res.data || null)).catch(() => {}); }, []);

  // Fora da tela, os balões param (não gastam bateria)
  useEffect(() => {
    if (!champ || !card.current) return;
    const io = new IntersectionObserver(([entry]) => {
      setInView(entry.isIntersecting);
      if (entry.intersectionRatio > .5 && firstToday(champ.month)) party();
    }, { threshold: [0, .55] });
    io.observe(card.current);
    return () => io.disconnect();
  }, [champ]);

  if (!champ) return null;
  const last = champ.churches.length - 1;
  const names = last > 0 ? `${champ.churches.slice(0, last).join(', ')}${tr(' e ')}${champ.churches[last]}` : champ.churches[0];
  const month = monthName(champ.month);

  return (
    <section ref={card} className={`card champion${inView ? ' is-on' : ''}`} aria-labelledby="champion-title">
      <div className="champion-sky" aria-hidden="true">
        <span className="champion-rays" />
        {BALLOONS.map(b => (
          <span key={b.left} className="champion-rise" style={{ left: `${b.left}%`, '--time': `${b.time}s`, '--delay': `-${b.delay}s`, '--size': b.size, '--rest': `-${b.rest}px` } as React.CSSProperties}>
            <span className="balloon" style={{ '--c': b.color } as React.CSSProperties} />
          </span>
        ))}
        {CONFETTI.map((c, i) => (
          <span key={i} className={`confetti is-${i % 3}`} style={{ left: `${c.left}%`, '--c': PARTY_COLORS[i % PARTY_COLORS.length], '--time': `${c.time}s`, '--delay': `-${c.delay}s`, '--sway': `${c.sway}px`, '--rest': `${c.rest}px` } as React.CSSProperties} />
        ))}
      </div>
      <div className="champion-body">
        <Trophy />
        <p className="champion-month">{last > 0 ? tr('Campeãs de {0}', month) : tr('Campeã de {0}', month)}</p>
        <h2 id="champion-title" className="champion-title">{tr('Parabéns,')} <strong>{names}!</strong></h2>
        <p className="champion-points">
          {tr('{0} pontos', champ.points.toLocaleString(LOCALE))}
          {champ.mine > 0 && <> · {champ.mine === 1 ? tr('1 é seu') : tr('{0} são seus', champ.mine.toLocaleString(LOCALE))}</>}
        </p>
        <button type="button" className="champion-btn" onClick={party}><Icon name="sparkles" size={18} /> {tr('Soltar confete')}</button>
        <p className="champion-next">{tr('O placar zerou e a corrida recomeçou!')}</p>
        {champ.notice && <TellYouth notice={champ.notice} names={names} />}
      </div>
    </section>
  );
};

export default ChampionCard;
