import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import UIkit from 'uikit';
import { api } from '../services/api';
import { announcePoints } from './Scoreboard';
import { DailyQuestionCard } from './Engage';
import Avatar from './Avatar';
import Icon from './Icon';
import Modal from './Modal';
import { tr, trx, LOCALE } from '../lib/i18n';

/* ─── Tipos (o que o servidor devolve) ──────────────────────── */
export interface Person { id: string; name: string; profileImage?: string | null }
// counts: a missão desta pessoa já conta hoje (quem entra com a chama acesa conta a partir de amanhã)
export interface FlamePerson extends Person { done: boolean; counts: boolean; away: boolean }
/** Uma chama: de 2 a 4 pessoas. people: todos, com quem está a ver em primeiro. */
export interface FlamePair {
  id: string; people: FlamePerson[]; count: number; record: number; litToday: boolean;
  meDone: boolean; out: { day: string; count: number } | null; atRisk: string[];
  graceLeft: boolean; since: string; days: { day: string; state: 'lit' | 'grace' | 'out' }[]; today: string;
  hoursLeft: number; nudgesLeft: number; endCooldown: boolean;
  invited: { id: string; to: Person }[]; seatsLeft: number;
}
export interface FlameState {
  today: string;
  verse: { reference: string; text: string } | null;
  mission: { verse: boolean; question: boolean; done: boolean };
  pair: FlamePair | null;
  invites: { id: string; from: Person; with: Person[] }[];
  waiting: { id: string; to: Person }[];
  cooldown: boolean;
  groupSize: number;
}

export const firstName = (name?: string) => (name || '').trim().split(/\s+/)[0] || '';
/** "Ana", "Ana e Bia", "Ana, Bia e Caio" */
export const nameList = (people: Person[]) => {
  const names = people.map(p => firstName(p.name));
  return names.length < 2 ? names.join('') : tr('{0} e {1}', names.slice(0, -1).join(', '), names[names.length - 1]);
};
export const othersOf = (pair: FlamePair) => pair.people.slice(1);
export const isGroup = (pair: FlamePair) => pair.people.length > 2;
/** Quem conta hoje e ainda não fez a missão (sem contar quem está a ver). */
export const missingOf = (pair: FlamePair) => othersOf(pair).filter(p => p.counts && !p.done);
const notify = (message: string, status: 'success' | 'danger' | 'warning' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });
// Avisa os outros cartões (feed, tela da chama) que algo mudou
export const flameChanged = () => window.dispatchEvent(new Event('fourux:flame'));
export const shortDate = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString(LOCALE, { day: '2-digit', month: '2-digit', timeZone: 'UTC' });
const leftText = (h: number) => (h >= 2 ? tr('Faltam {0} horas', h) : h === 1 ? tr('Falta 1 hora') : tr('Falta menos de 1 hora'));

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
      <p className="flame-burst-text">{count === 1 ? tr('A chama acendeu!') : tr('{0} dias de chama!', count)}</p>
    </div>
  );
};

// Mostra a animação uma vez por número novo (guardado neste aparelho)
export const useFlameBurst = (pair: FlamePair | null) => {
  const [burst, setBurst] = useState<number | null>(null);
  useEffect(() => {
    if (!pair || !pair.litToday || !pair.people[0].counts) return;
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
      notify(err.message || tr('Não foi possível guardar'));
    } finally {
      setSaving(false);
    }
  };
  const listen = () => {
    if (!verse || !canSpeak) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(`${verse.text}. ${verse.reference}.`);
    u.lang = LOCALE;
    u.rate = 0.95;
    u.onend = () => { setSpeaking(false); markVerse(); };
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(u);
  };

  return (
    <Modal title={tr('Missão de hoje · 1 minuto')} onClose={onClose} width={520}>
      <ol className="mission-steps">
        <li className={verseDone ? 'is-done' : ''}>
          <p className="mission-step-title">{verseDone ? <Icon name="check" size={16} /> : <span className="mission-num">1</span>} {tr('Versículo do dia')}</p>
          {verse ? (
            <blockquote className="mission-verse">“{verse.text}” <strong>{verse.reference}</strong></blockquote>
          ) : <p className="muted">{tr('Versículo indisponível agora.')}</p>}
          {!verseDone && (
            <div className="mission-actions">
              {canSpeak && <button type="button" className="form-btn" onClick={listen} disabled={speaking}><Icon name="audio" size={16} /> {speaking ? tr('Ouvindo…') : tr('Ouvir')}</button>}
              <button type="button" className="form-btn primary" onClick={markVerse} disabled={saving}>{tr('Amém, li')}</button>
            </div>
          )}
        </li>
        <li className={state.mission.question ? 'is-done' : ''}>
          <p className="mission-step-title">{state.mission.question ? <Icon name="check" size={16} /> : <span className="mission-num">2</span>} {tr('Pergunta do dia')}</p>
          <DailyQuestionCard />
        </li>
      </ol>
    </Modal>
  );
};

/* ─── Ações comuns (feed e tela da chama) ───────────────────── */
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
      notify(err.message || tr('Não foi possível'));
      return null;
    } finally {
      setBusy('');
    }
  };
  return { busy, run };
};

/* ─── Quem está na chama, com o estado de hoje ──────────────── */
export const PairFaces: React.FC<{ pair: FlamePair; size?: number; onInvite?: () => void }> = ({ pair, size = 44, onInvite }) => (
  <div className="flame-faces">
    {pair.people.map((p, i) => {
      const status = p.done ? tr('já fez a missão de hoje') : p.counts ? tr('ainda não fez a missão de hoje') : tr('conta a partir de amanhã');
      return (
        <span key={p.id} className={`flame-face${p.done && p.counts ? ' is-done' : ''}`}>
          <span className="flame-face-avatar">
            <Avatar name={p.name} profileImage={p.profileImage} size={size} />
            <span className="flame-face-mark" aria-hidden="true">{p.done && p.counts ? <Icon name="check" size={13} /> : '…'}</span>
          </span>
          <span className="flame-face-name">{i === 0 ? tr('Você') : firstName(p.name)}</span>
          {!p.counts && <span className="flame-face-note" aria-hidden="true">{tr('amanhã')}</span>}
          <span className="visually-hidden">{status}</span>
        </span>
      );
    })}
    {onInvite && pair.seatsLeft > 0 && (
      <button type="button" className="flame-face flame-face-add" onClick={onInvite} aria-label={tr('Convidar mais alguém para a chama')}>
        <span className="flame-face-avatar"><span className="flame-face-plus" style={{ width: size, height: size }} aria-hidden="true">+</span></span>
        <span className="flame-face-name" aria-hidden="true">{tr('Convidar')}</span>
      </button>
    )}
  </div>
);

// O recado de hoje da chama
export const todayLine = (pair: FlamePair) => {
  if (pair.out) return tr('A chama apagou no dia {0}. Recorde de vocês: {1} {2}.', shortDate(pair.out.day), pair.record, pair.record === 1 ? tr('dia') : tr('dias'));
  const missing = missingOf(pair);
  if (!pair.people[0].counts) return tr('Você entrou hoje. A sua missão conta a partir de amanhã.');
  if (pair.litToday) return isGroup(pair) ? tr('Todos fizeram hoje. Chama acesa! 🔥') : tr('Vocês dois fizeram hoje. Chama acesa! 🔥');
  if (pair.meDone) return missing.length === 1 ? tr('Falta {0} pra chama subir', nameList(missing)) : tr('Faltam {0} pra chama subir', nameList(missing));
  const did = othersOf(pair).filter(p => p.counts && p.done);
  if (!did.length) return tr('Ninguém fez a missão hoje ainda.');
  if (!missing.length) return isGroup(pair) ? tr('Todos já fizeram. Só falta você!') : tr('{0} já fez. Falta você!', nameList(did));
  return tr('Faltam você e {0}.', nameList(missing));
};

/** Grupo: quem já gastou a folga da semana e ainda não fez hoje. Se faltar, a chama apaga. */
export const riskLine = (pair: FlamePair) => {
  if (!pair.atRisk.length) return null;
  if (pair.atRisk.includes(pair.people[0].id)) return tr('Sem a sua missão hoje, a chama apaga.');
  return tr('Sem a missão de {0} hoje, a chama apaga.', nameList(pair.people.filter(p => pair.atRisk.includes(p.id))));
};
export const relightText = (pair: FlamePair) => (isGroup(pair) ? tr('Façam todos a missão de hoje para reacender 🔥') : tr('Façam os dois a missão de hoje para reacender 🔥'));

/** Depois de "Chamar": um nome só, ou todos os que faltavam. */
export const calledText = (pair: FlamePair) => {
  const missing = missingOf(pair);
  return missing.length === 1 ? tr('{0} foi chamado(a) no PV 🔥', nameList(missing)) : tr('{0} foram chamados no PV 🔥', nameList(missing));
};

/* ─── Convites: recebidos e à espera ────────────────────────── */
type Run = ReturnType<typeof useFlameActions>['run'];
export const FlameInvites: React.FC<{ state: FlameState; busy: string; run: Run }> = ({ state, busy, run }) => (
  <>
    {state.invites.map(inv => (
      <div key={inv.id} className="flame-invite">
        <Avatar name={inv.from.name} profileImage={inv.from.profileImage} size={36} />
        <span className="flame-invite-text">
          <strong>{firstName(inv.from.name)}</strong> {inv.with.length ? tr('te chamou pro grupo com {0}', nameList(inv.with)) : tr('te chamou pra acender a chama')}
        </span>
        <span className="flame-invite-actions">
          <button type="button" className="form-btn" disabled={!!busy} onClick={() => run(`d${inv.id}`, () => api.flameAction(inv.id, 'decline'))}>{tr('Recusar')}</button>
          <button type="button" className="form-btn primary" disabled={!!busy} onClick={() => run(`a${inv.id}`, () => api.flameAction(inv.id, 'accept'))}>{tr('Aceitar')}</button>
        </span>
      </div>
    ))}
  </>
);
export const FlameWaiting: React.FC<{ list: { id: string; to: Person }[]; busy: string; run: Run }> = ({ list, busy, run }) => (
  <>
    {list.map(w => (
      <p key={w.id} className="flame-sent">{trx('Esperando {0} aceitar ·', <strong>{firstName(w.to.name)}</strong>)} <button type="button" className="link-btn" disabled={!!busy} onClick={() => run(`c${w.id}`, () => api.flameAction(w.id, 'cancel'))}>{tr('Cancelar convite')}</button></p>
    ))}
  </>
);

/* ─── Topo do feed, ao lado do Desafio do dia ───────────────── */
type TileAct = 'mission' | 'nudge' | 'accept' | 'invite' | 'relight' | 'open';
/** O que o meio cartão diz e o que o botão dele faz agora: sempre uma coisa só. */
export const tileOf = (state: FlameState): { line: string; label: string; act: TileAct } => {
  const { pair, invites, waiting } = state;
  const open = { label: tr('Ver a chama'), act: 'open' as const };
  if (!pair) {
    if (invites.length) return { line: tr('{0} te chamou!', firstName(invites[0].from.name)), label: tr('Aceitar'), act: 'accept' };
    if (state.cooldown) return { line: tr('Amanhã você já pode entrar em outra'), ...open };
    if (waiting.length) {
      const line = tr('Esperando {0}', nameList(waiting.map(w => w.to)));
      return waiting.length < state.groupSize - 1 ? { line, label: tr('Chamar mais'), act: 'invite' } : { line, ...open };
    }
    return { line: tr('1 minuto por dia, com um amigo'), label: tr('Chamar amigo'), act: 'invite' };
  }
  if (pair.out) return { line: tr('Apagou. Recorde: {0}', pair.record), label: tr('Reacender'), act: 'relight' };
  // Entrou com a chama acesa: hoje ainda não conta
  if (!pair.people[0].counts) return { line: tr('A sua missão conta a partir de amanhã'), ...open };
  const missing = missingOf(pair);
  if (!state.mission.done) {
    const did = othersOf(pair).filter(p => p.counts && p.done);
    return { line: did.length && !missing.length ? tr('{0} já fez. Falta você!', nameList(did)) : tr('Falta a sua missão de hoje'), label: tr('Fazer · 1 min'), act: 'mission' };
  }
  if (!missing.length) return { line: tr('Acesa hoje!'), ...open };
  const line = missing.length === 1 ? tr('Falta {0}', nameList(missing)) : tr('Faltam {0}', nameList(missing));
  return pair.nudgesLeft > 0 ? { line, label: tr('Chamar'), act: 'nudge' } : { line, ...open };
};

/** A chama de hoje em meio cartão: os dias, com quem, o que falta e um botão. O resto está a um toque, em /chama. */
export const FlameTile: React.FC = () => {
  const navigate = useNavigate();
  const { state, failed, reload } = useFlame();
  const { busy, run } = useFlameActions(reload);
  const [mission, setMission] = useState(false);
  const { burst, clear } = useFlameBurst(state?.pair || null);
  useEffect(() => { if (burst) announcePoints(); }, [burst]);

  // Guarda o lugar enquanto carrega: o resto do topo não salta
  if (!state) return failed ? null : <section className="half-card flame-half is-loading" aria-hidden="true" />;
  const { pair } = state;
  const { line, label, act } = tileOf(state);

  const go = async () => {
    if (act === 'mission') setMission(true);
    else if (act === 'invite') navigate('/chama/convidar');
    else if (act === 'open') navigate('/chama');
    else if (act === 'accept') await run('accept', () => api.flameAction(state.invites[0].id, 'accept'));
    else if (pair && act === 'nudge') await run('nudge', () => api.flameAction(pair.id, 'nudge'), calledText(pair));
    else if (pair && act === 'relight') {
      await run('relight', () => api.flameAction(pair.id, 'relight'), relightText(pair));
      if (!state.mission.done) setMission(true);
    }
  };

  return (
    <>
      <section className={`half-card flame-half${pair?.out ? ' is-out' : pair?.litToday ? ' is-lit' : ''}`} aria-labelledby="flame-title">
        <Link to="/chama" className="half-main">
          <span id="flame-title" className="half-name">{tr('Chama Viva')}</span>
          <span className="flame-half-row">
            <FlameIcon size={38} out={!!pair?.out} />
            {pair && (pair.count || pair.out) ? <span className="flame-half-days"><strong>{pair.count}</strong> {pair.count === 1 ? tr('dia') : tr('dias')}</span>
              : pair ? <span className="flame-half-start">{tr('Começa hoje')}</span>
              : !state.invites.length && <span className="flame-half-start">{tr('Acenda a sua')}</span>}
            <span className="flame-half-faces" aria-hidden="true">
              {(pair ? othersOf(pair) : state.invites.slice(0, 1).map(i => i.from)).map(p => <Avatar key={p.id} name={p.name} profileImage={p.profileImage} size={32} />)}
            </span>
          </span>
          <span className="half-line">{line}</span>
        </Link>
        <button type="button" className="half-btn" disabled={!!busy} onClick={() => void go()}>{label}</button>
      </section>
      {mission && <MissionDialog state={state} onClose={() => { setMission(false); reload(); }} />}
      {burst !== null && <FlameBurst count={burst} onDone={clear} />}
    </>
  );
};

/* ─── No perfil: a chama atual, o recorde e os selos ────────── */
export const FlameProfile: React.FC<{ userId: string }> = ({ userId }) => {
  const [data, setData] = useState<{ current: { people: Person[]; count: number; out: boolean } | null; best: number; seals: number[] } | null>(null);
  useEffect(() => { api.getFlameProfile(userId).then(res => setData(res.data)).catch(() => setData(null)); }, [userId]);
  if (!data || (!data.current && !data.best)) return null;
  return (
    <section className="flame-profile" aria-label={tr('Chama Viva')}>
      <h2 className="list-label" style={{ fontSize: '14px', marginBottom: '8px' }}>{tr('Chama Viva')}</h2>
      <div className="flame-profile-row">
        <FlameIcon size={30} out={!data.current || data.current.out || data.current.count === 0} />
        <span>
          {data.current ? (
            <><strong>{data.current.count} {data.current.count === 1 ? tr('dia') : tr('dias')}</strong> {tr('com {0}', nameList(data.current.people))}</>
          ) : <>{tr('Sem chama agora')}</>}
          <span className="muted" style={{ display: 'block', fontSize: '13px' }}>{trx('Recorde: {0} {1}', data.best, data.best === 1 ? tr('dia') : tr('dias'))}</span>
        </span>
      </div>
      {data.seals.length > 0 && (
        <div className="flame-seals">
          {data.seals.map(s => <span key={s} className={`flame-seal s${s}`}>{trx('🔥 {0} dias', s)}</span>)}
        </div>
      )}
    </section>
  );
};

export const leftLabel = leftText;
