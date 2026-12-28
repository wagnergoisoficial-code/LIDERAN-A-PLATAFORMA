import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import Icon from '../components/Icon';
import { PENDING_CHECKIN_KEY } from './CheckIn';
import { LOCATION_DENIED, whereAmI } from '../lib/doorQr';
import { tr } from '../lib/i18n';

type State = 'loading' | 'ready' | 'locating' | 'invalid';

// Abre quando alguém aponta a câmera para o QR colado na porta da igreja.
// Confirma pelo GPS que o celular está na igreja e segue para a página da presença.
const Door = () => {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const key = params.get('k') || '';
  const navigate = useNavigate();
  const [info, setInfo] = useState<{ name: string; located: boolean } | null>(null);
  const [state, setState] = useState<State>('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    api.getDoorInfo(id, key)
      .then((res) => { setInfo(res.data); setState('ready'); })
      .catch((err) => { setError(err.message || tr('Não foi possível ler o QR')); setState('invalid'); });
  }, [id, key]);

  const mark = async () => {
    setState('locating');
    setError('');
    try {
      const here = await whereAmI();
      const res = await api.getDoorTicket({ congregationId: id, key, ...here });
      const { rollCallId, ticket, expiresAt } = res.data;
      try { localStorage.setItem(PENDING_CHECKIN_KEY, JSON.stringify({ rollCallId, ticket, expiresAt })); } catch { /* sem armazenamento */ }
      navigate(`/presenca/${rollCallId}`, { replace: true, state: { ticket } });
    } catch (err: any) {
      setError(err.message === 'DENIED' ? LOCATION_DENIED : err.message || tr('Não foi possível marcar a presença'));
      setState('ready');
    }
  };

  return (
    <main className="checkin-page">
      <div className="checkin-card card" role="status" aria-live="polite">
        <div className="checkin-brand">{tr('Fourux')}</div>

        {state === 'loading' && (
          <>
            <span uk-spinner="ratio: 1.2"></span>
            <p className="muted">{tr('Um instante…')}</p>
          </>
        )}

        {(state === 'ready' || state === 'locating') && info && (
          <>
            <span className="checkin-icon"><Icon name="location" size={36} /></span>
            <h1>{tr('Marcar presença')}</h1>
            <p className="checkin-what">{info.name}</p>
            {info.located ? (
              <>
                <p className="muted">{tr('O celular vai pedir a sua localização, só para confirmar que você está na igreja.')}</p>
                {error && <p className="checkin-error" role="alert">{error}</p>}
                <button type="button" className="form-btn primary checkin-btn" onClick={mark} disabled={state === 'locating'}>
                  {state === 'locating' ? tr('Confirmando…') : tr('Estou na igreja: marcar presença')}
                </button>
              </>
            ) : (
              <p className="checkin-error" role="alert">{tr('O líder ainda não salvou o local desta igreja. Avise a liderança.')}</p>
            )}
          </>
        )}

        {state === 'invalid' && (
          <>
            <span className="checkin-icon warn"><Icon name="warning" size={36} /></span>
            <h1>{tr('QR inválido')}</h1>
            <p className="muted">{error}</p>
            <Link to="/" className="form-btn checkin-btn">{tr('Abrir a Fourux')}</Link>
          </>
        )}
      </div>
    </main>
  );
};

export default Door;
