import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import UIkit from 'uikit';
import { api } from '../services/api';
import { announcePoints } from './Scoreboard';
import { DailyQuestionCard } from './Engage';
import Avatar from './Avatar';
import Icon from './Icon';
import Modal from './Modal';

/* ─── Tipos (o que o servidor devolve) ──────────────────────── */
export interface Person { id: string; name: string; profileImage?: string | null }
export interface FlamePair {
  id: string; partner: Person; count: number; record: number; litToday: boolean;
  meDone: boolean; partnerDone: boolean; out: { day: string; count: number } | null;
  graceLeft: boolean; since: string; days: { day: string; state: 'lit' | 'grace' | 'out' }[]; today: string;
  hoursLeft: number; nudgesLeft: number; partnerAway: boolean; endCooldown: boolean;
}
export interface FlameState {
  today: string;
  verse: { reference: string; text: string } | null;
  mission: { verse: boolean; question: boolean; done: boolean };
  pair: FlamePair | null;
  invites: { id: string; from: Person }[];
  sent: { id: string; to: Person } | null;
  cooldown: boolean;
}

export const firstName = (name?: string) => (name || '').trim().split(/\s+/)[0] || '';
const notify = (message: string, status: 'success' | 'danger' | 'warning' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });
// Avisa os outros cartões (feed, tela da dupla) que algo mudou
export const flameChanged = () => window.dispatchEvent(new Event('fourux:flame'));
export const shortDate = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });
const leftText = (h: number) => (h >= 2 ? `Faltam ${h} horas` : h === 1 ? 'Falta 1 hora' : 'Falta menos de 1 hora');

/* ─── A chama (desenho próprio, com brilho que mexe) ─────────── */
export const FlameIcon: React.FC<{ size?: number; out?: boolean; className?: string }> = ({ size = 64, out = false, className = '' }) => {
  const id = useRef(`fl${Math.random().toString(36).slice(2, 8)}`).current;
  return (
    <svg className={`flame-svg${out ? ' is-out' : ''} ${className}`} width={size} height={size * 1.25} viewBox="0 0 80 100" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}o`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor={out ? '#6b7280' : '#f97316'} />
          <stop offset=".55" stopColor={out ? '#9ca3af' : '#fb923c'} />
          <stop offset="1" stopColor={out ? '#d1d5db' : '#facc15'} />
        </linearGradient>
        <linearGradient id={`${id}i`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor={out ? '#e5e7eb' : '#fde047'} />
          <stop offset="1" stopColor={out ? '#f9fafb' : '#fffbeb'} />
        </linearGradient>
      </defs>
      <path className="flame-outer" fill={`url(#${id}o)`} d="M40 4c4 14 20 24 24 42 5 22-8 48-24 50C24 98 11 80 14 60c2-13 10-20 12-30 6 8 7 14 6 20 9-8 12-24 8-46z" />
      <path className="flame-inner" fill={`url(#${id}i)`} d="M41 46c2 8 12 14 12 27 0 11-6 19-13 19s-13-7-13-17c0-8 5-12 7-18 3 4 4 7 3 11 5-4 6-12 4-22z" />
    </svg>
  );
};

/* ─── Animação quando a chama sobe ──────────────────────────── */
export const FlameBurst: React.FC<{ count: number; onDone: () => void }> = ({ count, onDone }) => {
  useEffect(() => {
    const t = setTimeout(onDone, 2600);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div className="flame-burst" role="status" aria-live="polite" onClick={onDone}>
      <div className="flame-burst-glow" aria-hidden="true" />
      <FlameIcon size={150} className="flame-burst-icon" />
      <div className="flame-burst-count">{count}</div>
      <p className="flame-burst-text">{count === 1 ? 'A chama acendeu!' : `${count} dias de chama!`}</p>
    </div>
  );
};

// Mostra a animação uma vez por número novo (guardado neste aparelho)
export const useFlameBurst = (pair: FlamePair | null) => {
  const [burst, setBurst] = useState<number | null>(null);
  useEffect(() => {
    if (!pair || !pair.litToday) return;
    const key = `flame_seen_${pair.id}`;
    let seen = -1;
    try { seen = Number(localStorage.getItem(key) ?? -1); } catch { /* sem armazenamento */ }
    if (pair.count > seen) {
      try { localStorage.setItem(key, String(pair.count)); } catch { /* sem armazenamento */ }
      setBurst(pair.count);
    }
  }, [pair?.id, pair?.count, pair?.litToday]);
  return { burst, clear: () => setBurst(null) };
};

/* ─── O estado da Chama (com atualização quando algo muda) ──── */
export const useFlame = () => {
  const [state, setState] = useState<FlameState | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    api.getFlame().then(res => { setState(res.data); setFailed(false); }).catch(() => setFailed(true));
  }, []);
  useEffect(() => {
    load();
    const onChange = () => load();
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    window.addEventListener('fourux:flame', onChange);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('fourux:flame', onChange);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);
  return { state, failed, reload: load };
};

/* ─── Missão do dia: versículo (ler ou ouvir) + pergunta do dia ─ */
export const MissionDialog: React.FC<{ state: FlameState; onClose: () => void }> = ({ state, onClose }) => {
  const [verseDone, setVerseDone] = useState(state.mission.verse);
  const [speaking, setSpeaking] = useState(false);
  const [saving, setSaving] = useState(false);
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const verse = state.verse;

  useEffect(() => () => { if (canSpeak) window.speechSynthesis.cancel(); }, [canSpeak]);
  // As duas partes feitas (a pergunta pode ter sido respondida aqui): fecha sozinho
  useEffect(() => { if (state.mission.done) onClose(); }, [state.mission.done, onClose]);

  const markVerse = async () => {
    if (verseDone || saving) return;
    setSaving(true);
    try {
      const res = await api.flameVerse();
      setVerseDone(true);
      if (res.data?.done) onClose();
      flameChanged();
    } catch (err: any) {
      notify(err.message || 'Não foi possível guardar');
    } finally {
      setSaving(false);
    }
  };
  const listen = () => {
    if (!verse || !canSpeak) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(`${verse.text}. ${verse.reference}.`);
    u.lang = 'pt-BR';
    u.rate = 0.95;
    u.onend = () => { setSpeaking(false); markVerse(); };
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(u);
  };

  return (
    <Modal title="Missão de hoje · 1 minuto" onClose={onClose} width={520}>
      <ol className="mission-steps">
        <li className={verseDone ? 'is-done' : ''}>
          <p className="mission-step-title">{verseDone ? <Icon name="check" size={16} /> : <span className="mission-num">1</span>} Versículo do dia</p>
          {verse ? (
            <blockquote className="mission-verse">“{verse.text}” <strong>{verse.reference}</strong></blockquote>
          ) : <p className="muted">Versículo indisponível agora.</p>}
          {!verseDone && (
            <div className="mission-actions">
              {canSpeak && <button type="button" className="form-btn" onClick={listen} disabled={speaking}><Icon name="audio" size={16} /> {speaking ? 'Ouvindo…' : 'Ouvir'}</button>}
              <button type="button" className="form-btn primary" onClick={markVerse} disabled={saving}>Amém, li</button>
            </div>
          )}
        </li>
        <li className={state.mission.question ? 'is-done' : ''}>
          <p className="mission-step-title">{state.mission.question ? <Icon name="check" size={16} /> : <span className="mission-num">2</span>} Pergunta do dia</p>
          <DailyQuestionCard />
        </li>
      </ol>
    </Modal>
  );
};

/* ─── Ações comuns (feed e tela da dupla) ───────────────────── */
export const useFlameActions = (reload: () => void) => {
  const [busy, setBusy] = useState('');
  const run = async (key: string, fn: () => Promise<any>, ok?: string) => {
    setBusy(key);
    try {
      const res = await fn();
      if (ok || res?.message) notify(ok || res.message, 'success');
      flameChanged();
      reload();
      return res;
    } catch (err: any) {
      notify(err.message || 'Não foi possível');
      return null;
    } finally {
      setBusy('');
    }
  };
  return { busy, run };
};

/* ─── Os dois da dupla com o estado de hoje ─────────────────── */
export const PairFaces: React.FC<{ me: Person; pair: FlamePair; size?: number }> = ({ me, pair, size = 44 }) => (
  <div className="flame-faces">
    {[{ p: me, done: pair.meDone, label: 'Você' }, { p: pair.partner, done: pair.partnerDone, label: firstName(pair.partner.name) }].map(({ p, done, label }) => (
      <span key={p.id} className={`flame-face${done ? ' is-done' : ''}`}>
        <span className="flame-face-avatar">
          <Avatar name={p.name} profileImage={p.profileImage} size={size} />
          <span className="flame-face-mark" aria-hidden="true">{done ? <Icon name="check" size={13} /> : '…'}</span>
        </span>
        <span className="flame-face-name">{label}</span>
        <span className="visually-hidden">{done ? 'já fez a missão de hoje' : 'ainda não fez a missão de hoje'}</span>
      </span>
    ))}
  </div>
);

// O recado de hoje da dupla
export const todayLine = (pair: FlamePair) => {
  const name = firstName(pair.partner.name);
  if (pair.out) return `A chama apagou no dia ${shortDate(pair.out.day)}. Recorde de vocês: ${pair.record} ${pair.record === 1 ? 'dia' : 'dias'}.`;
  if (pair.litToday) return 'Vocês dois fizeram hoje. Chama acesa! 🔥';
  if (pair.meDone) return `Falta ${name} pra chama subir`;
  if (pair.partnerDone) return `${name} já fez. Falta você!`;
  return 'Ninguém fez a missão hoje ainda.';
};

/* ─── Cartão do feed ────────────────────────────────────────── */
export const FlameCard: React.FC<{ me: Person }> = ({ me }) => {
  const navigate = useNavigate();
  const { state, reload } = useFlame();
  const { busy, run } = useFlameActions(reload);
  const [mission, setMission] = useState(false);
  const { burst, clear } = useFlameBurst(state?.pair || null);
  useEffect(() => { if (burst) announcePoints(); }, [burst]);

  if (!state) return null;
  const pair = state.pair;

  // Sem dupla: convites recebidos, convite enviado ou o chamado para formar
  if (!pair) {
    return (
      <section className="card flame-card is-empty" aria-labelledby="flame-title">
        <div className="flame-card-row">
          <FlameIcon size={46} out />
          <div className="flame-card-text">
            <h2 id="flame-title">Chama Viva</h2>
            <p>Forme sua dupla e acenda a chama. Missão de 1 minuto por dia, os dois juntos.</p>
          </div>
        </div>
        {state.invites.map(inv => (
          <div key={inv.id} className="flame-invite">
            <Avatar name={inv.from.name} profileImage={inv.from.profileImage} size={36} />
            <span className="flame-invite-text"><strong>{firstName(inv.from.name)}</strong> te chamou pra acender a chama</span>
            <span className="flame-invite-actions">
              <button type="button" className="form-btn" disabled={!!busy} onClick={() => run(`d${inv.id}`, () => api.flameAction(inv.id, 'decline'))}>Recusar</button>
              <button type="button" className="form-btn primary" disabled={!!busy} onClick={() => run(`a${inv.id}`, () => api.flameAction(inv.id, 'accept'))}>Aceitar</button>
            </span>
          </div>
        ))}
        {state.sent ? (
          <p className="flame-sent">Esperando <strong>{firstName(state.sent.to.name)}</strong> aceitar · <button type="button" className="link-btn" disabled={!!busy} onClick={() => run('cancel', () => api.flameAction(state.sent!.id, 'cancel'))}>Cancelar convite</button></p>
        ) : state.cooldown ? (
          <p className="flame-sent">Você encerrou uma dupla hoje. Amanhã já pode formar outra.</p>
        ) : (
          <button type="button" className="flame-cta" onClick={() => navigate('/chama/convidar')}><Icon name="user-plus" size={18} /> Formar dupla</button>
        )}
      </section>
    );
  }

  return (
    <>
      <section className={`card flame-card${pair.out ? ' is-out' : pair.litToday ? ' is-lit' : ''}`} aria-labelledby="flame-title">
        <Link to="/chama" className="flame-card-main" aria-label={`Chama Viva: ${pair.count} dias com ${pair.partner.name}. Abrir a dupla`}>
          <span className="flame-card-fire">
            <FlameIcon size={52} out={!!pair.out || pair.count === 0} />
            <span className="flame-card-count">{pair.count}</span>
          </span>
          <span className="flame-card-text">
            <span id="flame-title" className="flame-card-title">Chama Viva · {pair.count} {pair.count === 1 ? 'dia' : 'dias'}</span>
            <span className="flame-card-line">{todayLine(pair)}</span>
          </span>
          <Icon name="chevron-right" size={20} />
        </Link>
        <div className="flame-card-bottom">
          <PairFaces me={me} pair={pair} size={36} />
          <span className="flame-card-actions">
            {pair.out && <button type="button" className="form-btn primary" disabled={!!busy} onClick={async () => {
              await run('relight', () => api.flameAction(pair.id, 'relight'), 'Façam os dois a missão de hoje para reacender 🔥');
              if (!state.mission.done) setMission(true);
            }}>Reacender</button>}
            {!pair.out && !state.mission.done && <button type="button" className="form-btn primary" onClick={() => setMission(true)}>Fazer a missão</button>}
            {state.mission.done && !pair.partnerDone && !pair.out && pair.nudgesLeft > 0 && (
              <button type="button" className="form-btn flame-nudge" disabled={!!busy} onClick={() => run('nudge', () => api.flameAction(pair.id, 'nudge'), `${firstName(pair.partner.name)} foi chamado(a) 🔥`)}>Chamar</button>
            )}
          </span>
        </div>
      </section>
      {mission && <MissionDialog state={state} onClose={() => { setMission(false); reload(); }} />}
      {burst !== null && <FlameBurst count={burst} onDone={clear} />}
    </>
  );
};

/* ─── No perfil: a chama atual, o recorde e os selos ────────── */
export const FlameProfile: React.FC<{ userId: string }> = ({ userId }) => {
  const [data, setData] = useState<{ current: { partner: Person; count: number; out: boolean } | null; best: number; seals: number[] } | null>(null);
  useEffect(() => { api.getFlameProfile(userId).then(res => setData(res.data)).catch(() => setData(null)); }, [userId]);
  if (!data || (!data.current && !data.best)) return null;
  return (
    <section className="flame-profile" aria-label="Chama Viva">
      <h2 className="list-label" style={{ fontSize: '14px', marginBottom: '8px' }}>Chama Viva</h2>
      <div className="flame-profile-row">
        <FlameIcon size={30} out={!data.current || data.current.out || data.current.count === 0} />
        <span>
          {data.current ? (
            <><strong>{data.current.count} {data.current.count === 1 ? 'dia' : 'dias'}</strong> com {data.current.partner.name}</>
          ) : <>Sem dupla agora</>}
          <span className="muted" style={{ display: 'block', fontSize: '13px' }}>Recorde: {data.best} {data.best === 1 ? 'dia' : 'dias'}</span>
        </span>
      </div>
      {data.seals.length > 0 && (
        <div className="flame-seals">
          {data.seals.map(s => <span key={s} className={`flame-seal s${s}`}>🔥 {s} dias</span>)}
        </div>
      )}
    </section>
  );
};

export const leftLabel = leftText;
