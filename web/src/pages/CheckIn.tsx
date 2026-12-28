import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import GenderChoice from '../components/GenderChoice';
import Icon from '../components/Icon';
import { PasswordInput } from '../components/AuthLayout';
import { LanguageSwitch } from '../components/Language';
import { isTooYoungToSignUp, todayInput } from '../components/GuardianFields';
import { tr, trx, trData, lang } from '../lib/i18n';

// Quem leu o QR sem a conta aberta: o bilhete fica guardado enquanto entra (15 minutos)
export const PENDING_CHECKIN_KEY = 'fourux-presenca-pendente';

interface Pending { rollCallId: string; ticket: string; expiresAt: number }

export const pendingCheckIn = (): Pending | null => {
  try {
    const value = JSON.parse(localStorage.getItem(PENDING_CHECKIN_KEY) || 'null');
    if (value && value.expiresAt > Date.now()) return value;
    localStorage.removeItem(PENDING_CHECKIN_KEY);
  } catch { /* sem armazenamento */ }
  return null;
};

// Mesma regra do servidor
const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

type State =
  | { kind: 'loading' }
  | { kind: 'done'; title: string; congregation: string | null; already: boolean; points: number; created?: boolean }
  | { kind: 'choose' }
  | { kind: 'visitor' }
  | { kind: 'visitorDone'; name: string }
  | { kind: 'register' }
  | { kind: 'error'; message: string };

// Abre quando alguém aponta a câmera para o QR da secretaria. Com conta: marca a presença.
// Sem conta: é visitante (diz quem convidou), cria a conta ali mesmo, ou entra na conta que já tem.
const CheckIn = () => {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const token = params.get('t') || '';
  // Vindo do QR fixo da porta: o bilhete chega junto (e também fica guardado)
  const passedTicket: string | undefined = (useLocation().state as any)?.ticket;
  const { isAuthenticated, isLoading, user, login } = useAuth();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [ticket, setTicket] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [visitor, setVisitor] = useState({ name: '', invitedBy: '' });
  const [form, setForm] = useState({ name: '', email: '', birthDate: '', gender: '', congregationId: '', password: '', confirmPassword: '' });
  // Chamada geral (de todas as igrejas): no cadastro a pessoa diz de qual igreja é
  const [congregations, setCongregations] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    if (state.kind !== 'register' || !ticket) return;
    api.getCheckInSignupInfo({ rollCallId: id, ticket }).then(res => setCongregations(res.data.congregations || [])).catch(() => setCongregations([]));
  }, [state.kind, ticket, id]);
  const [showPassword, setShowPassword] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (isLoading || started.current) return;
    started.current = true;

    if (!isAuthenticated) {
      if (!token) {
        const waiting = pendingCheckIn();
        const saved = waiting?.rollCallId === id ? waiting.ticket : passedTicket;
        if (saved) { setTicket(saved); setState({ kind: 'choose' }); return; }
        setState({ kind: 'error', message: tr('Aponte a câmera para o QR na tela da secretaria.') });
        return;
      }
      api.getCheckInTicket({ rollCallId: id, token })
        .then((res) => {
          setTicket(res.data.ticket);
          try { localStorage.setItem(PENDING_CHECKIN_KEY, JSON.stringify({ rollCallId: id, ...res.data })); } catch { /* sem armazenamento */ }
          setState({ kind: 'choose' });
        })
        .catch((err) => setState({ kind: 'error', message: err.message || tr('Não foi possível ler o QR') }));
      return;
    }

    const pending = pendingCheckIn();
    const saved = token ? undefined : pending?.rollCallId === id ? pending.ticket : passedTicket;
    if (!token && !saved) { setState({ kind: 'error', message: tr('Aponte a câmera para o QR na tela da secretaria.') }); return; }
    api.checkIn({ rollCallId: id, token: token || undefined, ticket: saved })
      .then((res) => {
        try { localStorage.removeItem(PENDING_CHECKIN_KEY); } catch { /* sem armazenamento */ }
        setState({ kind: 'done', title: res.data.title, congregation: res.data.congregation, already: res.data.alreadyMarked, points: res.data.points || 0 });
        try { navigator.vibrate?.(60); } catch { /* sem vibração */ }
      })
      .catch((err) => setState({ kind: 'error', message: err.message || tr('Não foi possível marcar a presença') }));
  }, [id, token, isAuthenticated, isLoading]);

  const sendVisitor = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.registerVisitor({ rollCallId: id, ticket, name: visitor.name.trim(), invitedBy: visitor.invitedBy.trim() || undefined });
      setState({ kind: 'visitorDone', name: visitor.name.trim().split(' ')[0] });
    } catch (err: any) {
      setError(err.message || tr('Não foi possível enviar'));
    } finally {
      setBusy(false);
    }
  };

  const minor = isTooYoungToSignUp(form.birthDate);
  const createAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!PASSWORD_RULE.test(form.password)) { setError(tr('A senha deve ter pelo menos 8 caracteres, com letra maiúscula, minúscula e número.')); return; }
    if (form.password !== form.confirmPassword) { setError(tr('As senhas não conferem.')); return; }
    setBusy(true);
    try {
      const { congregationId, ...rest } = form;
      const res = await api.registerByCheckIn({ rollCallId: id, ticket, ...rest, language: lang, ...(congregationId && { congregationId }) });
      login(res.data.user, res.data.token);
      try { localStorage.removeItem(PENDING_CHECKIN_KEY); } catch { /* sem armazenamento */ }
      const c = res.data.checkIn || {};
      setState({ kind: 'done', title: c.title || tr('Culto'), congregation: c.congregation || null, already: false, points: c.points || 0, created: true });
    } catch (err: any) {
      setError(err.message || tr('Não foi possível criar a conta'));
    } finally {
      setBusy(false);
    }
  };

  const firstName = (user?.name || '').split(' ')[0];

  return (
    <main className="checkin-page">
      <div className="checkin-card card" role="status" aria-live="polite">
        <div className="checkin-brand">Fourux</div>
        {/* O código do QR vence em segundos: ao reabrir, a página usa o bilhete já guardado */}
        {!isAuthenticated && ['choose', 'visitor', 'register'].includes(state.kind) && (
          <LanguageSwitch beforeReload={() => window.history.replaceState(null, '', window.location.pathname)} />
        )}

        {state.kind === 'loading' && (
          <>
            <span uk-spinner="ratio: 1.2"></span>
            <p className="muted">{tr('Um instante…')}</p>
          </>
        )}

        {state.kind === 'done' && (
          <>
            <span className="checkin-icon ok"><Icon name="check" size={40} /></span>
            <h1>{state.created ? tr('Bem-vindo{0}!', firstName ? `, ${firstName}` : '') : state.already ? tr('Você já estava na chamada') : tr('Presença marcada{0}!', firstName ? `, ${firstName}` : '')}</h1>
            <p className="checkin-what">{trData(state.title)}{state.congregation ? ` · ${state.congregation}` : ''}</p>
            {state.points > 0 && <p className="checkin-points">{tr('+{0} pontos{1}', state.points, state.congregation ? tr(' para a {0}', state.congregation) : '')}</p>}
            <p className="muted">{state.created ? tr('A sua conta foi criada e a presença já conta.') : tr('Bom encontro. Pode guardar o celular.')}</p>
            <Link to="/" className="form-btn primary checkin-btn">{tr('Abrir a Fourux')}</Link>
          </>
        )}

        {state.kind === 'choose' && (
          <>
            <h1>{tr('Bem-vindo ao culto!')}</h1>
            <p className="muted">{tr('Escolha uma opção:')}</p>
            <div className="checkin-options">
              <button type="button" className="checkin-option" onClick={() => setState({ kind: 'visitor' })}>
                <Icon name="heart" size={22} /> <span><strong>{tr('Sou visitante')}</strong><span>{tr('É a minha primeira vez ou estou visitando')}</span></span>
              </button>
              <button type="button" className="checkin-option" onClick={() => setState({ kind: 'register' })}>
                <Icon name="user-plus" size={22} /> <span><strong>{tr('Quero criar a minha conta')}</strong><span>{tr('Faço parte dos jovens e ainda não tenho conta')}</span></span>
              </button>
              <Link to="/login" className="checkin-option">
                <Icon name="lock" size={22} /> <span><strong>{tr('Já tenho conta')}</strong><span>{tr('Entrar; a presença é marcada logo a seguir')}</span></span>
              </Link>
            </div>
          </>
        )}

        {state.kind === 'visitor' && (
          <form className="checkin-form" onSubmit={sendVisitor}>
            <h1>{tr('Que bom ter você aqui!')}</h1>
            <label className="form-label" htmlFor="vis-name">{tr('O seu nome')}</label>
            <input id="vis-name" className="form-input" required minLength={2} maxLength={60} autoComplete="name" value={visitor.name}
              onChange={e => setVisitor({ ...visitor, name: e.target.value })} />
            <label className="form-label" htmlFor="vis-by">{trx('Quem te convidou? {0}', <span className="faint" style={{ fontWeight: 400 }}>{tr('(opcional)')}</span>)}</label>
            <input id="vis-by" className="form-input" maxLength={60} value={visitor.invitedBy} placeholder={tr('Nome de quem te chamou')}
              onChange={e => setVisitor({ ...visitor, invitedBy: e.target.value })} />
            {error && <p className="checkin-error" role="alert">{error}</p>}
            <button type="submit" className="form-btn primary checkin-btn" disabled={busy || visitor.name.trim().length < 2}>{busy ? tr('Enviando…') : tr('Enviar')}</button>
            <button type="button" className="link-btn" onClick={() => setState({ kind: 'choose' })}>{tr('Voltar')}</button>
          </form>
        )}

        {state.kind === 'visitorDone' && (
          <>
            <span className="checkin-icon ok"><Icon name="heart" size={36} /></span>
            <h1>{tr('Seja bem-vindo, {0}!', state.name)}</h1>
            <p className="muted">{tr('Ficamos muito felizes com a sua visita. Volte sempre!')}</p>
            <button type="button" className="form-btn checkin-btn" onClick={() => setState({ kind: 'register' })}>{tr('Quero fazer parte: criar a minha conta')}</button>
          </>
        )}

        {state.kind === 'register' && (
          <form className="checkin-form" onSubmit={createAccount}>
            <h1>{tr('Criar a sua conta')}</h1>
            <label className="form-label" htmlFor="reg-name">{tr('Nome completo')}</label>
            <input id="reg-name" className="form-input" required minLength={2} autoComplete="name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
            <label className="form-label" htmlFor="reg-email">{tr('E-mail')}</label>
            <input id="reg-email" className="form-input" type="email" required autoComplete="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
            <label className="form-label" htmlFor="reg-birth">{tr('Data de nascimento')}</label>
            <input id="reg-birth" className="form-input" type="date" required max={todayInput()} value={form.birthDate} onChange={e => setForm({ ...form, birthDate: e.target.value })} />
            {minor && <p className="checkin-error" role="alert">{tr('Menores de 13 anos são cadastrados pelo líder, com a autorização dos pais. Hoje, entre como visitante.')}</p>}
            <GenderChoice idPrefix="reg" value={form.gender} onChange={gender => setForm({ ...form, gender })} />
            {congregations.length > 0 && (
              <>
                <label className="form-label" htmlFor="reg-congregation">{tr('De qual igreja você é?')}</label>
                <select id="reg-congregation" className="form-input" required value={form.congregationId} onChange={e => setForm({ ...form, congregationId: e.target.value })}>
                  <option value="" disabled>{tr('Escolha a sua igreja')}</option>
                  {congregations.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </>
            )}
            <label className="form-label" htmlFor="reg-pass">{tr('Senha')}</label>
            <PasswordInput id="reg-pass" name="password" autoComplete="new-password" value={form.password} onChange={v => setForm({ ...form, password: v })}
              visible={showPassword} placeholder={tr('Crie uma senha')} onToggle={() => setShowPassword(v => !v)} toggleControls="reg-pass reg-confirm" describedBy="reg-pass-hint" />
            <p className="form-hint" id="reg-pass-hint">{tr('Mínimo de 8 caracteres, com letra maiúscula, minúscula e número.')}</p>
            <label className="form-label" htmlFor="reg-confirm">{tr('Confirmar senha')}</label>
            <PasswordInput id="reg-confirm" name="confirmPassword" autoComplete="new-password" value={form.confirmPassword} onChange={v => setForm({ ...form, confirmPassword: v })}
              visible={showPassword} placeholder={tr('Repita a senha')} />
            {error && <p className="checkin-error" role="alert">{error}</p>}
            <button type="submit" className="form-btn primary checkin-btn" disabled={busy || minor}>{busy ? tr('Criando…') : tr('Criar conta e marcar presença')}</button>
            <button type="button" className="link-btn" onClick={() => setState({ kind: 'choose' })}>{tr('Voltar')}</button>
          </form>
        )}

        {state.kind === 'error' && (
          <>
            <span className="checkin-icon warn"><Icon name="warning" size={36} /></span>
            <h1>{tr('Não deu para marcar')}</h1>
            <p className="muted">{state.message}</p>
            <Link to="/" className="form-btn checkin-btn">{tr('Abrir a Fourux')}</Link>
          </>
        )}
      </div>
    </main>
  );
};

export default CheckIn;
