import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import Icon from '../components/Icon';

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

type State =
  | { kind: 'loading' }
  | { kind: 'done'; title: string; congregation: string | null; already: boolean; points: number }
  | { kind: 'login' }
  | { kind: 'error'; message: string };

// Abre quando o jovem aponta a câmera para o QR da secretaria: marca a presença e confirma
const CheckIn = () => {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const token = params.get('t') || '';
  const { isAuthenticated, isLoading, user } = useAuth();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const started = useRef(false);

  useEffect(() => {
    if (isLoading || started.current) return;
    started.current = true;

    if (!isAuthenticated) {
      if (!token) { setState({ kind: 'error', message: 'Aponte a câmera para o QR na tela da secretaria.' }); return; }
      api.getCheckInTicket({ rollCallId: id, token })
        .then((res) => {
          try { localStorage.setItem(PENDING_CHECKIN_KEY, JSON.stringify({ rollCallId: id, ...res.data })); } catch { /* sem armazenamento */ }
          setState({ kind: 'login' });
        })
        .catch((err) => setState({ kind: 'error', message: err.message || 'Não foi possível ler o QR' }));
      return;
    }

    const pending = pendingCheckIn();
    const ticket = !token && pending?.rollCallId === id ? pending.ticket : undefined;
    if (!token && !ticket) { setState({ kind: 'error', message: 'Aponte a câmera para o QR na tela da secretaria.' }); return; }
    api.checkIn({ rollCallId: id, token: token || undefined, ticket })
      .then((res) => {
        try { localStorage.removeItem(PENDING_CHECKIN_KEY); } catch { /* sem armazenamento */ }
        setState({ kind: 'done', title: res.data.title, congregation: res.data.congregation, already: res.data.alreadyMarked, points: res.data.points || 0 });
        try { navigator.vibrate?.(60); } catch { /* sem vibração */ }
      })
      .catch((err) => setState({ kind: 'error', message: err.message || 'Não foi possível marcar a presença' }));
  }, [id, token, isAuthenticated, isLoading]);

  const firstName = (user?.name || '').split(' ')[0];

  return (
    <main className="checkin-page">
      <div className="checkin-card card" role="status" aria-live="polite">
        <div className="checkin-brand">Fourux</div>

        {state.kind === 'loading' && (
          <>
            <span uk-spinner="ratio: 1.2"></span>
            <p className="muted">Marcando a sua presença…</p>
          </>
        )}

        {state.kind === 'done' && (
          <>
            <span className="checkin-icon ok"><Icon name="check" size={40} /></span>
            <h1>{state.already ? 'Você já estava na chamada' : `Presença marcada${firstName ? `, ${firstName}` : ''}!`}</h1>
            <p className="checkin-what">{state.title}{state.congregation ? ` · ${state.congregation}` : ''}</p>
            {state.points > 0 && <p className="checkin-points">+{state.points} pontos{state.congregation ? ` para a ${state.congregation}` : ''}</p>}
            <p className="muted">Bom encontro. Pode guardar o celular.</p>
            <Link to="/" className="form-btn primary checkin-btn">Abrir a Fourux</Link>
          </>
        )}

        {state.kind === 'login' && (
          <>
            <span className="checkin-icon"><Icon name="lock" size={36} /></span>
            <h1>Falta entrar na sua conta</h1>
            <p className="muted">Entre na Fourux neste celular. A presença é marcada logo a seguir. Você tem 15 minutos.</p>
            <Link to="/login" className="form-btn primary checkin-btn">Entrar</Link>
          </>
        )}

        {state.kind === 'error' && (
          <>
            <span className="checkin-icon warn"><Icon name="warning" size={36} /></span>
            <h1>Não deu para marcar</h1>
            <p className="muted">{state.message}</p>
            <Link to="/" className="form-btn checkin-btn">Abrir a Fourux</Link>
          </>
        )}
      </div>
    </main>
  );
};

export default CheckIn;
