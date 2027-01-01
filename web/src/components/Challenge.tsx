import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import UIkit from 'uikit';
import { api } from '../services/api';
import Avatar from './Avatar';
import Icon from './Icon';
import { announcePoints } from './Scoreboard';
import { tr, trx } from '../lib/i18n';

// Desafio do dia: meio cartão no topo do feed, ao lado da Chama Viva. Sai às 6h e vale até as 21h.
// Mostra o título e um botão só; o toque abre o resto, na largura toda.
interface Challenge {
  day: string; phase: 'cedo' | 'aberto' | 'encerrado'; opensAt: string; closesAt: string; points: number;
  id?: string; kind?: 'livre' | 'mensagem' | 'oracao' | 'biblia'; kindLabel?: string; title?: string; text?: string | null; minutes?: number | null;
  canTake?: boolean; done?: boolean; note?: string | null; startedAt?: string | null; doneCount?: number; streak?: number;
  tried?: boolean; canTry?: boolean; triedPoints?: number; triedCount?: number;
  target?: { id: string; name: string; profileImage?: string | null; congregation?: string | null } | null;
}

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });
const left = (iso: string, now: number) => {
  const ms = Math.max(0, new Date(iso).getTime() - now);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return h > 0 ? tr('{0}h {1}min', h, String(m).padStart(2, '0')) : tr('{0} min', m);
};
const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const ChallengeCard: React.FC = () => {
  const navigate = useNavigate();
  // undefined: ainda não chegou
  const [c, setC] = useState<Challenge | null | undefined>(undefined);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [open, setOpen] = useState(false);

  const load = useCallback(() => { api.getChallenge().then(res => setC(res.data || null)).catch(() => setC(prev => prev ?? null)); }, []);
  useEffect(() => {
    load();
    const onFocus = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onFocus);
    return () => document.removeEventListener('visibilitychange', onFocus);
  }, [load]);
  // O relógio: de minuto em minuto; a cada segundo enquanto a oração corre
  const praying = !!(c?.kind === 'oracao' && c.startedAt && !c.done);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), praying ? 1000 : 30000);
    return () => clearInterval(t);
  }, [praying]);
  // Passou das 6h ou das 21h com a página aberta: atualiza
  useEffect(() => {
    if (!c) return;
    const edge = c.phase === 'cedo' ? c.opensAt : c.phase === 'aberto' ? c.closesAt : null;
    if (edge && now >= new Date(edge).getTime()) load();
  }, [now, c, load]);

  if (c === undefined) return <section className="half-card is-loading" aria-hidden="true" />;
  if (!c) return null;

  const run = async (fn: () => Promise<any>) => {
    setBusy(true);
    try {
      const res = await fn();
      setC(res.data);
      if (res.data?.gained) {
        announcePoints();
        notify(res.data.tried ? tr('Valeu pela sinceridade! +{0} pontos', res.data.gained) : tr('Desafio cumprido! +{0} pontos 🔥', res.data.gained), 'success');
      }
    } catch (err: any) {
      notify(err.message || tr('Não deu certo. Tente de novo.'));
    } finally {
      setBusy(false);
    }
  };
  const openChat = async () => {
    if (!c.target) return;
    try {
      const res = await api.startConversation(c.target.id);
      navigate(`/messages?c=${res.data.id}`);
    } catch (err: any) {
      notify(err.message || tr('Não foi possível abrir a conversa'));
    }
  };

  const closed = c.phase === 'encerrado';
  if (c.phase === 'cedo' || c.done || closed) {
    const state = c.done ? 'is-done' : closed ? 'is-closed' : 'is-waiting';
    return (
      <section className={`half-card challenge-card is-line ${state}`} aria-label={tr('Desafio do dia')}>
        <span className="half-name">{tr('Desafio do dia')}</span>
        <span className="challenge-state" aria-hidden="true"><Icon name={c.done ? 'check' : 'clock'} size={24} strokeWidth={2.5} /></span>
        <span className="challenge-line">
          {c.tried ? tr('Você tentou. Valeu! +{0}', c.triedPoints ?? 10)
            : c.done ? tr('Cumprido! +{0}', c.points)
            : closed ? tr('Amanhã, às 6h, tem outro')
            : tr('Sai às 6h e vale {0} pontos', c.points)}
        </span>
        {c.done && !!c.streak && c.streak > 1 && (
          <span className="challenge-streak">{tr('🔥 {0} dias seguidos', c.streak)}</span>
        )}
      </section>
    );
  }

  const prayLeft = c.kind === 'oracao' && c.startedAt ? (c.minutes || 10) * 60000 - (now - new Date(c.startedAt).getTime()) : null;
  // A oração já começou: o relógio aparece sem precisar de tocar
  const expanded = open || praying;
  if (!expanded) {
    return (
      <section className="half-card challenge-card" aria-labelledby="challenge-title">
        <div className="half-main">
          <span className="half-name">{tr('Desafio do dia')}</span>
          <h2 id="challenge-title" className="challenge-title">{c.title}</h2>
          {!!c.doneCount && <span className="challenge-count">{c.doneCount === 1 ? tr('1 jovem já fez') : tr('{0} jovens já fizeram', c.doneCount)}</span>}
        </div>
        <button type="button" className="half-btn" aria-expanded={false} onClick={() => setOpen(true)}>{c.canTake ? tr('Fazer · +{0}', c.points) : tr('Ver o desafio')}</button>
      </section>
    );
  }

  return (
    <section className="challenge-card is-open" aria-labelledby="challenge-title">
      <div className="challenge-top">
        <span className="challenge-badge"><Icon name="fire" size={16} /> {tr('Desafio do dia')}</span>
        <span className="challenge-points">+{c.points}</span>
        {!praying && <button type="button" className="challenge-close" aria-label={tr('Fechar')} onClick={() => setOpen(false)}><Icon name="close" size={22} /></button>}
      </div>
      <h2 id="challenge-title" className="challenge-title">{c.title}</h2>
      {c.text && <p className="challenge-text">{c.text}</p>}

      {c.canTake && (
        <>
          {c.kind === 'mensagem' && c.target && (
            <div className="challenge-target">
              <Avatar name={c.target.name} profileImage={c.target.profileImage} size={44} />
              <span><strong>{c.target.name}</strong>{c.target.congregation && <span className="challenge-meta">{c.target.congregation}</span>}</span>
              <button type="button" className="challenge-btn is-light" onClick={openChat}><Icon name="send" size={18} /> {tr('Mandar mensagem')}</button>
            </div>
          )}
          {c.kind === 'oracao' && (
            <div className="challenge-timer" aria-live="polite">
              {prayLeft === null ? (
                <button type="button" className="challenge-btn is-light" disabled={busy} onClick={() => run(api.startChallenge)}>
                  <Icon name="praying" size={18} /> {trx('Começar a orar ({0} min)', c.minutes)}
                </button>
              ) : prayLeft > 0 ? (
                <p className="challenge-clock">{mmss(prayLeft)}<span>{tr('Ore com calma. Pode fechar a Fourux: o tempo continua contando.')}</span></p>
              ) : <p className="challenge-clock">0:00<span>{tr('Tempo cumprido! Agora é só concluir.')}</span></p>}
            </div>
          )}
          {c.kind === 'biblia' && (
            <button type="button" className="challenge-btn is-light" onClick={() => navigate('/biblia')}><Icon name="book" size={18} /> {tr('Abrir a Bíblia')}</button>
          )}
          {c.kind === 'livre' && (
            <>
              <label className="visually-hidden" htmlFor="challenge-note">{tr('Como foi?')}</label>
              <textarea id="challenge-note" className="challenge-input" rows={2} maxLength={300} placeholder={tr('Como foi? Conte em poucas palavras.')}
                value={note} onChange={e => setNote(e.target.value)} />
            </>
          )}
          {!(c.kind === 'oracao' && prayLeft === null) && <button type="button" className="challenge-btn" disabled={busy || (c.kind === 'livre' && note.trim().length < 5) || (prayLeft !== null && prayLeft > 0) || (c.kind === 'oracao' && prayLeft === null)}
            onClick={() => run(() => api.completeChallenge(c.kind === 'livre' ? note.trim() : undefined))}>
            {busy ? tr('Conferindo…') : c.kind === 'mensagem' ? tr('Já mandei') : c.kind === 'biblia' ? tr('Já li') : tr('Cumpri o desafio')}
          </button>}
          {c.canTry && c.kind === 'livre' && (
            <button type="button" className="challenge-btn is-light challenge-try" disabled={busy || note.trim().length < 5}
              onClick={() => run(() => api.completeChallenge(note.trim(), true))}>
              {tr('Tentei, mas não consegui (+{0})', c.triedPoints ?? 10)}
            </button>
          )}
        </>
      )}

      <p className="challenge-foot">
        <span><Icon name="clock" size={14} /> {trx('Termina às 21h · faltam {0}', left(c.closesAt, now))}</span>
        {!!c.doneCount && <span>{c.doneCount} {c.doneCount === 1 ? tr('jovem já cumpriu') : tr('jovens já cumpriram')}</span>}
        {!!c.triedCount && <span>{c.triedCount} {c.triedCount === 1 ? tr('tentou') : tr('tentaram')}</span>}
      </p>
    </section>
  );
};

export default ChallengeCard;
