import React, { useEffect, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../../services/api';
import PageHeader from '../../components/PageHeader';
import Avatar from '../../components/Avatar';
import Icon from '../../components/Icon';
import { tr, trx, LOCALE } from '../../lib/i18n';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

interface Managed { id: string; day: string; kind: string; kindLabel: string; title: string; text: string | null; minutes: number | null; isAuto: boolean; done: number }
interface Done { id: string; name: string; profileImage?: string | null; congregation: string | null; doneAt: string; note: string | null; tried?: boolean }
interface Data { today: string; kinds: { value: string; label: string }[]; challenges: Managed[]; doneToday: Done[] }

const DAY_MS = 24 * 60 * 60 * 1000;
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const dayLabel = (day: string, today: string) => {
  if (day === today) return tr('Hoje');
  if (day === addDays(today, 1)) return tr('Amanhã');
  return new Date(`${day}T12:00:00Z`).toLocaleDateString(LOCALE, { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' });
};
const HINTS: Record<string, string> = {
  livre: tr('O jovem toca em "Cumpri" e conta em poucas palavras como foi. Ex.: ligar para o líder ou para o pastor.'),
  mensagem: tr('A Fourux sorteia uma pessoa (de outra igreja, quando dá) e só vale depois que ele mandar a mensagem pela Fourux.'),
  oracao: tr('O cronômetro roda na Fourux; só dá para concluir depois dos minutos.'),
  biblia: tr('Vale depois que ele ler um capítulo até o fim (a Fourux marca sozinha).'),
};

/** Liderança e Vértice: lançam o Desafio do dia (6h às 21h) e veem quem cumpriu. */
const VerticeChallenge = () => {
  const [data, setData] = useState<Data | null>(null);
  const [day, setDay] = useState('');
  const [kind, setKind] = useState('livre');
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [minutes, setMinutes] = useState(15);
  const [saving, setSaving] = useState(false);

  const load = () => api.getScheduledChallenges().then(res => {
    setData(res.data);
    setDay(d => d || addDays(res.data.today, 1));
  }).catch((err: any) => notify(err.message || tr('Não foi possível carregar')));
  useEffect(() => { load(); }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.scheduleChallenge({ day, kind, title: title.trim(), text: text.trim() || undefined, minutes: kind === 'oracao' ? minutes : null });
      notify(res.message || tr('Desafio agendado'), 'success');
      setTitle(''); setText(''); setDay(addDays(day, 1));
      load();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível agendar'));
    } finally {
      setSaving(false);
    }
  };
  const remove = async (c: Managed) => {
    if (!confirm(tr('Apagar este desafio? No dia dele entra um desafio do banco.'))) return;
    try { await api.deleteChallenge(c.id); load(); } catch (err: any) { notify(err.message || tr('Não foi possível apagar')); }
  };

  return (
    <div>
      <PageHeader title={tr('Desafio do dia')} subtitle={tr('Sai às 6h e vale até as 21h. Vale 30 pontos (7 dias seguidos: +20). Aviso no celular às 7h e lembrete às 18h para quem não cumpriu. Dia sem desafio agendado: a Fourux escolhe um do banco.')} />

      {!data ? (
        <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>
      ) : (
        <>
          <h2 className="list-label">{tr('Quem cumpriu hoje · {0}', data.doneToday.length)}</h2>
          <div className="card challenge-admin-box">
            {data.doneToday.length === 0 ? <p className="muted" style={{ margin: 0 }}>{tr('Ninguém ainda.')}</p> : (
              <ul className="challenge-admin-done">
                {data.doneToday.map(d => (
                  <li key={d.id}>
                    <Avatar name={d.name} profileImage={d.profileImage} size={34} />
                    <span>
                      <strong>{d.name}</strong>{d.congregation && <span className="muted"> · {d.congregation}</span>}
                      {d.tried && <span className="challenge-admin-tried">{tr('Tentou, mas não conseguiu')}</span>}
                      {d.note && <span className="challenge-admin-note">“{d.note}”</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <h2 className="list-label">{tr('Próximos desafios')}</h2>
          <ul className="dq-admin-list">
            {data.challenges.map(c => (
              <li key={c.id} className="card dq-admin-item">
                <div className="dq-admin-top">
                  <span className="dq-admin-day">{dayLabel(c.day, data.today)}</span>
                  <span className="dq-admin-tag">{c.kindLabel}{c.minutes ? ` · ${c.minutes} min` : ''}</span>
                  <span className="dq-admin-tag">{c.isAuto ? tr('Do banco') : tr('Agendado')}</span>
                  {c.done > 0 && <span className="dq-admin-tag">{trx('{0} cumpriram', c.done)}</span>}
                  {!c.isAuto && c.done === 0 && (
                    <button type="button" className="icon-btn" aria-label={tr('Apagar desafio')} onClick={() => remove(c)}><Icon name="trash" size={18} /></button>
                  )}
                </div>
                <p className="dq-admin-q">{c.title}</p>
                {c.text && <p className="form-hint" style={{ margin: 0 }}>{c.text}</p>}
              </li>
            ))}
          </ul>

          <form className="card idea-form" onSubmit={save}>
            <h2 className="list-label" style={{ marginTop: 0 }}>{tr('Lançar um desafio')}</h2>
            <label className="form-label" htmlFor="ch-day">{tr('Dia')}</label>
            <input id="ch-day" type="date" className="form-input" required value={day} min={data.today} max={addDays(data.today, 30)} onChange={e => setDay(e.target.value)} />
            <label className="form-label" htmlFor="ch-kind" style={{ marginTop: '12px' }}>{tr('Tipo')}</label>
            <select id="ch-kind" className="form-input" value={kind} onChange={e => setKind(e.target.value)}>
              {data.kinds.map(k => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
            <p className="form-hint">{HINTS[kind]}</p>
            <label className="form-label" htmlFor="ch-title" style={{ marginTop: '12px' }}>{tr('Desafio')}</label>
            <input id="ch-title" className="form-input" maxLength={80} required value={title} onChange={e => setTitle(e.target.value)}
              placeholder={kind === 'mensagem' ? tr('Ex.: Mande uma mensagem de ânimo') : kind === 'oracao' ? tr('Ex.: Ore pela sua família') : tr('Ex.: Ligue para o seu líder')} />
            <label className="form-label" htmlFor="ch-text" style={{ marginTop: '12px' }}>{tr('Explicação (opcional)')}</label>
            <textarea id="ch-text" className="form-input" rows={2} maxLength={300} value={text} onChange={e => setText(e.target.value)}
              placeholder={tr('Ex.: Pergunte como ele está, se precisa de alguma coisa, e ofereça ajuda.')} />
            {kind === 'oracao' && (
              <>
                <label className="form-label" htmlFor="ch-min" style={{ marginTop: '12px' }}>{tr('Minutos de oração')}</label>
                <input id="ch-min" type="number" className="form-input" min={5} max={60} value={minutes} onChange={e => setMinutes(Number(e.target.value) || 15)} />
              </>
            )}
            <div className="form-btn-row">
              <button type="submit" className="form-btn primary" disabled={saving || title.trim().length < 5 || !day}>{saving ? tr('Agendando…') : tr('Lançar desafio')}</button>
            </div>
          </form>
        </>
      )}
    </div>
  );
};

export default VerticeChallenge;
