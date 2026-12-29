import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Avatar from '../components/Avatar';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import PageHeader from '../components/PageHeader';
import {
  FlameBurst, FlameIcon, FlameInvites, FlamePair, FlamePerson, FlameWaiting, MissionDialog, PairFaces, Person, calledText,
  firstName, isGroup, leftLabel, missingOf, nameList, othersOf, relightText, riskLine, shortDate, todayLine,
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

/** Tela da chama (grupo de 4 ou dupla antiga): chama grande, recorde, convites, calendário, Chamar, ranking e sair. */
const Chama = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { state, reload } = useFlame();
  const { busy, run } = useFlameActions(reload);
  const [mission, setMission] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<FlamePerson | null>(null);
  const [ranking, setRanking] = useState<RankRow[] | null>(null);
  const { burst, clear } = useFlameBurst(state?.pair || null);

  useEffect(() => { api.getFlameRanking().then(res => setRanking(res.data || [])).catch(() => setRanking([])); }, [state?.pair?.count]);

  if (!state || !user) return <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>;
  const pair = state.pair;
  const group = !!pair && isGroup(pair);
  const missing = pair ? missingOf(pair) : [];
  const risk = pair && riskLine(pair);
  const canLeave = group || !!pair?.forming;
  const canNudge = !!pair && !pair.forming && !pair.out && state.mission.done && missing.length > 0;
  const goInvite = () => navigate('/chama/convidar');

  return (
    <div className="flame-page">
      <PageHeader title={tr('Chama Viva')} subtitle={tr('Missão de 1 minuto por dia, em grupo de {0}. Se todos fizerem, a chama sobe.', state.groupSize)} />

      {!pair ? (
        <section className="card flame-hero is-empty">
          <FlameIcon size={90} out />
          <h2>{tr('Monte seu grupo de {0} e acenda a chama', state.groupSize)}</h2>
          <p className="muted">{tr('Convide 3 amigos da comunidade. Todo dia cada um faz a missão: o versículo do dia e a pergunta do dia.')}</p>
          <FlameInvites state={state} busy={busy} run={run} />
          <FlameWaiting list={state.waiting} busy={busy} run={run} />
          {state.cooldown ? (
            <p className="flame-sent">{tr('Você saiu de uma chama hoje. Amanhã já pode entrar em outra.')}</p>
          ) : state.waiting.length < state.groupSize - 1 && (
            <button type="button" className="flame-cta" onClick={goInvite}><Icon name="user-plus" size={18} /> {state.waiting.length ? tr('Convidar mais alguém') : tr('Convidar amigos')}</button>
          )}
        </section>
      ) : pair.forming ? (
        <section className="card flame-hero is-empty">
          <FlameIcon size={90} out />
          <h2>{tr('Grupo com {0} de {1}', pair.people.length, state.groupSize)}</h2>
          <p className="muted">{todayLine(pair, state.groupSize)}</p>
          <PairFaces pair={pair} size={50} onInvite={goInvite} />
          <FlameWaiting list={pair.invited} busy={busy} run={run} />
          {pair.seatsLeft > 0 && <button type="button" className="flame-cta" onClick={goInvite}><Icon name="user-plus" size={18} /> {tr('Convidar amigos')}</button>}
        </section>
      ) : (
        <>
          <section className={`card flame-hero${pair.out ? ' is-out' : pair.litToday ? ' is-lit' : ''}`}>
            <div className="flame-hero-fire">
              <FlameIcon size={120} out={!!pair.out || pair.count === 0} />
              <span className="flame-hero-count">{pair.count}</span>
            </div>
            <p className="flame-hero-days">{pair.out ? tr('Chama apagada · com {0}', nameList(othersOf(pair))) : tr('{0} {1} com {2}', pair.count, pair.count === 1 ? tr('dia') : tr('dias'), nameList(othersOf(pair)))}</p>
            <p className="flame-hero-record">{trx('Recorde de vocês: {0}', <strong>{pair.record} {pair.record === 1 ? tr('dia') : tr('dias')}</strong>)}{!pair.out && <> · {group ? (pair.graceLeft ? tr('Sua folga da semana disponível') : tr('Sua folga da semana já usada')) : pair.graceLeft ? tr('Folga da semana disponível') : tr('Folga da semana já usada')}</>}</p>
            <PairFaces pair={pair} size={group || pair.seatsLeft > 0 ? 50 : 56} onInvite={goInvite} />
            <FlameWaiting list={pair.invited} busy={busy} run={run} />
            <p className="flame-hero-line">{todayLine(pair)}{pair.out && tr(' Reacender?')}</p>
            {!pair.out && !pair.litToday && <p className="flame-hero-left">{trx('{0} para a meia-noite', leftLabel(pair.hoursLeft))}</p>}
            {risk && <p className="flame-hero-risk">{risk}</p>}
            <div className="flame-hero-actions">
              {pair.out && <button type="button" className="form-btn primary" disabled={!!busy} onClick={async () => {
                await run('relight', () => api.flameAction(pair.id, 'relight'), relightText(pair));
                if (!state.mission.done) setMission(true);
              }}>{tr('Reacender')}</button>}
              {!pair.out && !state.mission.done && <button type="button" className="form-btn primary" onClick={() => setMission(true)}>{tr('Fazer a missão de hoje')}</button>}
              {canNudge && (
                <button type="button" className="form-btn flame-nudge" disabled={!!busy || pair.nudgesLeft === 0}
                  onClick={() => run('nudge', () => api.flameAction(pair.id, 'nudge'), calledText(pair))}>
                  <Icon name="send" size={16} /> {tr('Chamar {0}{1}', nameList(missing), pair.nudgesLeft < 3 ? ` (${pair.nudgesLeft})` : '')}
                </button>
              )}
            </div>
          </section>

          {group && othersOf(pair).filter(p => p.away).map(p => (
            <div key={p.id} className="card flame-away">
              <span>{tr('{0} está há 3 dias sem fazer a missão.', firstName(p.name))}</span>
              <button type="button" className="form-btn" disabled={!!busy} onClick={() => setConfirmRemove(p)}>{tr('Tirar do grupo')}</button>
            </div>
          ))}

          <h2 className="list-label">{tr('Dias de chama')}</h2>
          <section className="card flame-cal-card"><FlameCalendar pair={pair} /></section>
        </>
      )}

      <details className="card flame-rules">
        <summary>{tr('Como funciona a chama em grupo')}</summary>
        <p>{tr('O grupo tem {0} pessoas. A chama começa no dia em que a última entra.', state.groupSize)}</p>
        <p>{tr('A chama sobe quando todos fazem a missão no mesmo dia.')}</p>
        <p>{tr('Cada um tem uma folga por semana. Se a mesma pessoa faltar duas vezes na semana, a chama apaga.')}</p>
        <p>{tr('Se alguém sai, a chama continua com os outros, e vocês podem convidar outra pessoa.')}</p>
        <p>{tr('Quem entra com a chama já acesa conta a partir do dia seguinte.')}</p>
        <p>{tr('Quem já tinha dupla continua com a sua chama e a folga dos dois. Se quiser, pode chamar mais 2 amigos.')}</p>
      </details>

      <h2 className="list-label">{tr('Maiores chamas da comunidade')}</h2>
      <section className="card flame-rank">
        {ranking === null ? <span uk-spinner="ratio: 0.6"></span> : ranking.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>{tr('Nenhuma chama acesa ainda. A sua pode ser a primeira!')}</p>
        ) : ranking.map((r, i) => (
          <div key={r.id} className={`flame-rank-row${pair?.id === r.id ? ' is-mine' : ''}`}>
            <span className="flame-rank-pos">{tr('{0}º', i + 1)}</span>
            <span className="flame-rank-faces">{r.people.map(p => <Avatar key={p.id} name={p.name} profileImage={p.profileImage} size={30} />)}</span>
            <span className="flame-rank-names truncate">{nameList(r.people)}</span>
            <span className="flame-rank-count">🔥 {r.count}</span>
          </div>
        ))}
      </section>

      {pair && (
        <div className="flame-end">
          <button type="button" className="link-btn" onClick={() => setConfirmEnd(true)}>{canLeave ? tr('Sair do grupo') : tr('Encerrar dupla')}</button>
        </div>
      )}

      {pair && confirmEnd && canLeave && (
        <Modal title={tr('Sair do grupo')} onClose={() => setConfirmEnd(false)} width={440}>
          <p style={{ marginTop: 0 }}><strong>{tr('Você vai sair do grupo com {0}. Tem certeza?', nameList(othersOf(pair)))}</strong></p>
          <p className="muted">{pair.forming ? tr('A chama ainda não começou. Você pode entrar em outro grupo na hora.') : tr('A chama continua com eles, e o seu recorde fica no seu perfil. Você só poderá entrar em outra chama amanhã.')}</p>
          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={() => setConfirmEnd(false)}>{tr('Cancelar')}</button>
            <button type="button" className="form-btn danger" disabled={!!busy} onClick={async () => { setConfirmEnd(false); await run('end', () => api.flameAction(pair.id, 'end')); }}>{tr('Sair do grupo')}</button>
          </div>
        </Modal>
      )}
      {pair && confirmRemove && (
        <Modal title={tr('Tirar do grupo')} onClose={() => setConfirmRemove(null)} width={440}>
          <p style={{ marginTop: 0 }}><strong>{tr('Tirar {0} do grupo?', firstName(confirmRemove.name))}</strong></p>
          <p className="muted">{tr('A chama continua com vocês. {0} recebe um aviso e pode entrar em outra chama quando quiser.', firstName(confirmRemove.name))}</p>
          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={() => setConfirmRemove(null)}>{tr('Cancelar')}</button>
            <button type="button" className="form-btn danger" disabled={!!busy} onClick={async () => { const id = confirmRemove.id; setConfirmRemove(null); await run('remove', () => api.flameRemove(pair.id, id)); }}>{tr('Tirar do grupo')}</button>
          </div>
        </Modal>
      )}
      {pair && confirmEnd && !canLeave && (
        <Modal title={tr('Encerrar dupla')} onClose={() => setConfirmEnd(false)} width={440}>
          <p style={{ marginTop: 0 }}><strong>{tr('A chama de {0} {1} vai encerrar. Tem certeza?', pair.count, pair.count === 1 ? tr('dia') : tr('dias'))}</strong></p>
          <p className="muted">{trx('O recorde de vocês ({0} {1}) fica guardado no perfil dos dois. {2}', pair.record, pair.record === 1 ? tr('dia') : tr('dias'), pair.endCooldown ? tr('Você só poderá entrar em um grupo amanhã.') : tr('{0} sumiu há 3 dias: você pode entrar em um grupo na hora.', firstName(othersOf(pair)[0].name)))}</p>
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
