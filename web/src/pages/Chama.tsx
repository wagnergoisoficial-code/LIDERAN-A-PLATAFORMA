import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Avatar from '../components/Avatar';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import PageHeader from '../components/PageHeader';
import {
  FlameBurst, FlameIcon, FlamePair, MissionDialog, PairFaces, Person, firstName, leftLabel, shortDate, todayLine,
  useFlame, useFlameActions, useFlameBurst,
} from '../components/Flame';
import { tr, trx, lang } from '../lib/i18n';

const DAY_MS = 24 * 60 * 60 * 1000;
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
const WEEK = lang === 'en' ? ['S', 'M', 'T', 'W', 'T', 'F', 'S'] : ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

/** Calendário das últimas 5 semanas: acesos, folgas, o dia em que apagou e hoje. */
const FlameCalendar: React.FC<{ pair: FlamePair }> = ({ pair }) => {
  const cells = useMemo(() => {
    const byDay = new Map(pair.days.map(d => [d.day, d.state]));
    const thisWeek = addDays(pair.today, -weekday(pair.today));
    const sinceWeek = pair.since ? addDays(pair.since, -weekday(pair.since)) : thisWeek;
    let start = addDays(thisWeek, -28);
    if (sinceWeek > start) start = sinceWeek;
    if (start > addDays(thisWeek, -7)) start = addDays(thisWeek, -7);
    const weeks = Math.round((Date.parse(`${thisWeek}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / (7 * DAY_MS)) + 1;
    return Array.from({ length: weeks * 7 }, (_, i) => {
      const day = addDays(start, i);
      let state: string = byDay.get(day) || '';
      if (day === pair.today) state = pair.litToday ? 'lit today' : 'today';
      else if (day > pair.today) state = 'future';
      return { day, state };
    });
  }, [pair]);
  return (
    <div className="flame-cal" aria-label={tr('Dias acesos nas últimas semanas')}>
      {WEEK.map((w, i) => <span key={i} className="flame-cal-head" aria-hidden="true">{w}</span>)}
      {cells.map(c => (
        <span key={c.day} className={`flame-cal-day ${c.state}`} title={shortDate(c.day)}
          aria-label={`${shortDate(c.day)}: ${c.state.includes('lit') ? tr('chama acesa') : c.state === 'grace' ? tr('folga') : c.state === 'out' ? tr('apagou') : c.state === 'today' ? tr('hoje') : tr('sem chama')}`}>
          {c.state.includes('lit') ? '🔥' : c.state === 'grace' ? '💤' : c.state === 'out' ? '✕' : Number(c.day.slice(8))}
        </span>
      ))}
      <p className="flame-cal-legend">{tr('🔥 acesa · 💤 folga da semana · ✕ apagou')}</p>
    </div>
  );
};

interface RankRow { id: string; count: number; record: number; people: Person[] }

/** Tela da dupla: chama grande, recorde, calendário, Chamar, ranking e encerrar. */
const Chama = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { state, reload } = useFlame();
  const { busy, run } = useFlameActions(reload);
  const [mission, setMission] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ranking, setRanking] = useState<RankRow[] | null>(null);
  const { burst, clear } = useFlameBurst(state?.pair || null);

  useEffect(() => { api.getFlameRanking().then(res => setRanking(res.data || [])).catch(() => setRanking([])); }, [state?.pair?.count]);

  if (!state || !user) return <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>;
  const pair = state.pair;
  const me: Person = { id: user.id, name: user.name, profileImage: user.profileImage };

  return (
    <div className="flame-page">
      <PageHeader title={tr('Chama Viva')} subtitle={tr('Missão de 1 minuto por dia, os dois juntos. Se os dois fizerem, a chama sobe.')} />

      {!pair ? (
        <section className="card flame-hero is-empty">
          <FlameIcon size={90} out />
          <h2>{tr('Forme sua dupla e acenda a chama')}</h2>
          <p className="muted">{tr('Chame um amigo da comunidade. Todo dia cada um faz a missão: o versículo do dia e a pergunta do dia.')}</p>
          {state.invites.map(inv => (
            <div key={inv.id} className="flame-invite">
              <Avatar name={inv.from.name} profileImage={inv.from.profileImage} size={36} />
              <span className="flame-invite-text"><strong>{firstName(inv.from.name)}</strong> {tr('te chamou pra acender a chama')}</span>
              <span className="flame-invite-actions">
                <button type="button" className="form-btn" disabled={!!busy} onClick={() => run('d', () => api.flameAction(inv.id, 'decline'))}>{tr('Recusar')}</button>
                <button type="button" className="form-btn primary" disabled={!!busy} onClick={() => run('a', () => api.flameAction(inv.id, 'accept'))}>{tr('Aceitar')}</button>
              </span>
            </div>
          ))}
          {state.sent ? (
            <p className="flame-sent">{trx('Esperando {0} aceitar ·', <strong>{firstName(state.sent.to.name)}</strong>)} <button type="button" className="link-btn" onClick={() => run('c', () => api.flameAction(state.sent!.id, 'cancel'))}>{tr('Cancelar convite')}</button></p>
          ) : state.cooldown ? (
            <p className="flame-sent">{tr('Você encerrou uma dupla hoje. Amanhã já pode formar outra.')}</p>
          ) : (
            <button type="button" className="flame-cta" onClick={() => navigate('/chama/convidar')}><Icon name="user-plus" size={18} /> {tr('Convidar um amigo')}</button>
          )}
        </section>
      ) : (
        <>
          <section className={`card flame-hero${pair.out ? ' is-out' : pair.litToday ? ' is-lit' : ''}`}>
            <div className="flame-hero-fire">
              <FlameIcon size={120} out={!!pair.out || pair.count === 0} />
              <span className="flame-hero-count">{pair.count}</span>
            </div>
            <p className="flame-hero-days">{pair.out ? tr('Chama apagada · dupla com {0}', firstName(pair.partner.name)) : tr('{0} {1} com {2}', pair.count, pair.count === 1 ? tr('dia') : tr('dias'), firstName(pair.partner.name))}</p>
            <p className="flame-hero-record">{trx('Recorde de vocês: {0}', <strong>{pair.record} {pair.record === 1 ? tr('dia') : tr('dias')}</strong>)}{!pair.out && <> · {pair.graceLeft ? tr('Folga da semana disponível') : tr('Folga da semana já usada')}</>}</p>
            <PairFaces me={me} pair={pair} size={56} />
            <p className="flame-hero-line">{todayLine(pair)}{pair.out && tr(' Reacender?')}</p>
            {!pair.out && !pair.litToday && <p className="flame-hero-left">{trx('{0} para a meia-noite', leftLabel(pair.hoursLeft))}</p>}
            <div className="flame-hero-actions">
              {pair.out && <button type="button" className="form-btn primary" disabled={!!busy} onClick={async () => {
                await run('relight', () => api.flameAction(pair.id, 'relight'), tr('Façam os dois a missão de hoje para reacender 🔥'));
                if (!state.mission.done) setMission(true);
              }}>{tr('Reacender')}</button>}
              {!pair.out && !state.mission.done && <button type="button" className="form-btn primary" onClick={() => setMission(true)}>{tr('Fazer a missão de hoje')}</button>}
              {state.mission.done && !pair.partnerDone && !pair.out && (
                <button type="button" className="form-btn flame-nudge" disabled={!!busy || pair.nudgesLeft === 0}
                  onClick={() => run('nudge', () => api.flameAction(pair.id, 'nudge'), tr('{0} foi chamado(a) no PV 🔥', firstName(pair.partner.name)))}>
                  <Icon name="send" size={16} /> {tr('Chamar {0}{1}', firstName(pair.partner.name), pair.nudgesLeft < 3 ? ` (${pair.nudgesLeft})` : '')}
                </button>
              )}
            </div>
          </section>

          <h2 className="list-label">{tr('Dias de chama')}</h2>
          <section className="card flame-cal-card"><FlameCalendar pair={pair} /></section>
        </>
      )}

      <h2 className="list-label">{tr('Maiores chamas da comunidade')}</h2>
      <section className="card flame-rank">
        {ranking === null ? <span uk-spinner="ratio: 0.6"></span> : ranking.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>{tr('Nenhuma chama acesa ainda. A sua pode ser a primeira!')}</p>
        ) : ranking.map((r, i) => (
          <div key={r.id} className={`flame-rank-row${pair?.id === r.id ? ' is-mine' : ''}`}>
            <span className="flame-rank-pos">{tr('{0}º', i + 1)}</span>
            <span className="flame-rank-faces">{r.people.map(p => <Avatar key={p.id} name={p.name} profileImage={p.profileImage} size={30} />)}</span>
            <span className="flame-rank-names truncate">{r.people.map(p => firstName(p.name)).join(tr(' e '))}</span>
            <span className="flame-rank-count">🔥 {r.count}</span>
          </div>
        ))}
      </section>

      {pair && (
        <div className="flame-end">
          <button type="button" className="link-btn" onClick={() => setConfirmEnd(true)}>{tr('Encerrar dupla')}</button>
        </div>
      )}

      {pair && confirmEnd && (
        <Modal title={tr('Encerrar dupla')} onClose={() => setConfirmEnd(false)} width={440}>
          <p style={{ marginTop: 0 }}><strong>{tr('A chama de {0} {1} vai encerrar. Tem certeza?', pair.count, pair.count === 1 ? tr('dia') : tr('dias'))}</strong></p>
          <p className="muted">{trx('O recorde de vocês ({0} {1}) fica guardado no perfil dos dois. {2}', pair.record, pair.record === 1 ? tr('dia') : tr('dias'), pair.endCooldown ? tr('Você só poderá formar outra dupla amanhã.') : tr('{0} sumiu há 3 dias: você pode formar outra dupla na hora.', firstName(pair.partner.name)))}</p>
          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={() => setConfirmEnd(false)}>{tr('Cancelar')}</button>
            <button type="button" className="form-btn danger" disabled={!!busy} onClick={async () => { setConfirmEnd(false); await run('end', () => api.flameAction(pair.id, 'end'), tr('Dupla encerrada')); }}>{tr('Encerrar')}</button>
          </div>
        </Modal>
      )}
      {mission && <MissionDialog state={state} onClose={() => { setMission(false); reload(); }} />}
      {burst !== null && <FlameBurst count={burst} onDone={clear} />}
      <p className="flame-back"><Link to="/">{tr('Voltar ao feed')}</Link></p>
    </div>
  );
};

export default Chama;
