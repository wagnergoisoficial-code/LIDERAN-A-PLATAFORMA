import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { api } from '../services/api';
import Icon from './Icon';
import { tr, trx } from '../lib/i18n';

interface Person { id: string; name: string }
interface Props { rollCallId: string; onClose: (presentIds: string[]) => void }

const POLL_MS = 3000;
const WINDOW_MS = 30000;

// Tela da secretaria no encontro: QR grande que muda a cada 30 segundos e quem já chegou
const AttendanceQr = ({ rollCallId, onClose }: Props) => {
  const [qr, setQr] = useState('');
  const [token, setToken] = useState('');
  const [expiresAt, setExpiresAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [info, setInfo] = useState<{ title: string; congregation: string | null } | null>(null);
  const [present, setPresent] = useState<Person[]>([]);
  const [arrivals, setArrivals] = useState<Person[]>([]);
  const [visitors, setVisitors] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState('');
  const known = useRef<Set<string> | null>(null);
  const presentRef = useRef<Person[]>([]);
  const boxRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.getAttendanceQr(rollCallId);
      const data = res.data;
      setError('');
      setInfo({ title: data.title, congregation: data.congregation });
      setToken(data.token);
      setExpiresAt(Date.now() + data.expiresInMs);
      setPresent(data.present);
      setVisitors(data.visitors || []);
      presentRef.current = data.present;
      // Quem acabou de chegar aparece em destaque (na primeira leitura, ninguém é "novo")
      if (known.current) {
        const fresh = data.present.filter((p: Person) => !known.current!.has(p.id));
        if (fresh.length) setArrivals((a) => [...fresh.reverse(), ...a.filter((x) => !fresh.some((f: Person) => f.id === x.id))].slice(0, 6));
      }
      known.current = new Set(data.present.map((p: Person) => p.id));
    } catch (err: any) {
      setError(err.message || tr('Não foi possível carregar o QR'));
    }
  }, [rollCallId]);

  useEffect(() => {
    load();
    const poll = setInterval(load, POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => { clearInterval(poll); clearInterval(tick); };
  }, [load]);

  useEffect(() => {
    if (!token) return;
    const url = `${window.location.origin}/presenca/${rollCallId}?t=${encodeURIComponent(token)}`;
    QRCode.toDataURL(url, { margin: 2, width: 720, errorCorrectionLevel: 'M' }).then(setQr).catch(() => setQr(''));
  }, [token, rollCallId]);

  // A tela não apaga enquanto o QR está aberto
  useEffect(() => {
    let lock: any = null;
    const ask = () => (navigator as any).wakeLock?.request('screen').then((l: any) => { lock = l; }).catch(() => {});
    ask();
    const again = () => { if (document.visibilityState === 'visible') ask(); };
    document.addEventListener('visibilitychange', again);
    return () => { document.removeEventListener('visibilitychange', again); lock?.release?.().catch?.(() => {}); };
  }, []);

  const close = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    onClose(presentRef.current.map((p) => p.id));
  }, [onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.fullscreenElement) close(); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  }, [close]);

  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else boxRef.current?.requestFullscreen?.().catch(() => {});
  };

  const left = Math.max(0, expiresAt - now);
  const seconds = Math.ceil(left / 1000);

  return (
    <div className="aqr" ref={boxRef} role="dialog" aria-modal="true" aria-label={tr('QR de presença')}>
      <div className="aqr-top">
        <div>
          <p className="aqr-kicker">{tr('Marque sua presença')}</p>
          <h2 className="aqr-title">{info?.title || tr('Chamada')}{info?.congregation ? <span> · {info.congregation}</span> : null}</h2>
        </div>
        <div className="aqr-actions">
          <button type="button" className="aqr-btn" onClick={fullscreen} aria-label={tr('Tela cheia')}><Icon name="fullscreen" size={20} /></button>
          <button type="button" className="aqr-btn" onClick={close} aria-label={tr('Fechar o QR')}><Icon name="close" size={22} /></button>
        </div>
      </div>

      <div className="aqr-body">
        <div className="aqr-code">
          {error ? (
            <p className="aqr-error"><Icon name="warning" size={22} /> {error}</p>
          ) : qr ? (
            <img src={qr} alt={tr('QR de presença. Aponte a câmera do celular.')} />
          ) : (
            <span uk-spinner="ratio: 1.5"></span>
          )}
          <div className="aqr-timer" aria-hidden="true"><span style={{ width: `${(left / WINDOW_MS) * 100}%` }} /></div>
          <p className="aqr-hint">{trx('Aponte a câmera do celular. O código muda em {0}s.', seconds)}</p>
        </div>

        <aside className="aqr-side" aria-live="polite">
          <p className="aqr-count"><strong>{present.length}</strong> {present.length === 1 ? tr('presente') : tr('presentes')}</p>
          {visitors.length > 0 && (
            <p className="aqr-visitors"><strong>{visitors.length} {visitors.length === 1 ? tr('visitante') : tr('visitantes')}</strong> · {visitors.map(v => v.name.split(' ')[0]).join(', ')}</p>
          )}
          {arrivals.length > 0 && (
            <>
              <p className="aqr-label">{tr('Acabou de chegar')}</p>
              <ul className="aqr-arrivals">
                {arrivals.map((p, i) => <li key={p.id} className={i === 0 ? 'is-new' : ''}>{p.name}</li>)}
              </ul>
            </>
          )}
        </aside>
      </div>
    </div>
  );
};

export default AttendanceQr;
