import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useRadio, forWho } from '../lib/radio';
import { timeAgo } from '../lib/format';
import { RadioPlayButton, RadioRequestDialog } from '../components/Radio';
import EmptyState from '../components/EmptyState';
import Icon from '../components/Icon';
import { tr, trData, trKey } from '../lib/i18n';

// O nome de sempre está gravado em português; outro nome que a administração escreva fica igual
const RADIO_NAME = trKey('Rádio Fourux');

interface Mine { id: string; kind: 'oracao' | 'louvor'; text: string; dedication?: string | null; status: 'new' | 'read'; createdAt: string }

/** Rádio Fourux: ouvir ao vivo e mandar pedidos de oração e de louvor. */
const Radio: React.FC = () => {
  const { user } = useAuth();
  const { config, state } = useRadio();
  const [asking, setAsking] = useState<'oracao' | 'louvor' | null>(null);
  const [mine, setMine] = useState<Mine[]>([]);
  const canAsk = !!user?.churchId;

  const loadMine = useCallback(() => { api.getMyRadioRequests().then(res => setMine(res.data || [])).catch(() => {}); }, []);
  useEffect(() => { loadMine(); }, [loadMine]);

  if (config === null) return <div className="page is-narrow"><div className="loading-block" role="status" aria-label={tr('Carregando')}><span uk-spinner="ratio: 1"></span></div></div>;
  const on = state === 'playing' || state === 'loading';

  return (
    <div className="page is-narrow">
      <section className={`radio-hero${on ? ' is-on' : ''}`} aria-labelledby="radio-name">
        <span className="radio-hero-icon" aria-hidden="true"><Icon name="radio" size={34} /></span>
        <h1 id="radio-name" className="radio-hero-title">{config.name === RADIO_NAME ? trData(RADIO_NAME) : config.name}</h1>
        {config.live ? (
          <>
            <p className="radio-hero-sub">{state === 'error' ? tr('A rádio não respondeu. Toque em ouvir de novo.') : on ? <><span className="radio-dot" aria-hidden="true"></span> {tr('Ao vivo agora')}</> : tr('Louvor ao vivo, dentro da Fourux')}</p>
            <RadioPlayButton />
          </>
        ) : (
          <p className="radio-hero-sub">{tr('A rádio entra no ar em breve.')}</p>
        )}
      </section>

      {canAsk && (
        <div className="radio-asks">
          <button type="button" className="radio-ask" onClick={() => setAsking('oracao')}>
            <Icon name="praying" size={24} />
            <span><strong>{tr('Pedir oração')}</strong><span>{tr('A rádio ora com você')}</span></span>
          </button>
          <button type="button" className="radio-ask" onClick={() => setAsking('louvor')}>
            <Icon name="music" size={24} />
            <span><strong>{tr('Pedir louvor')}</strong><span>{tr('Escolha a próxima música')}</span></span>
          </button>
        </div>
      )}

      {canAsk && (
        <section className="section" aria-labelledby="radio-mine">
          <h2 id="radio-mine" className="list-label">{tr('Seus pedidos')}</h2>
          {mine.length === 0 ? (
            <div className="card"><EmptyState icon="radio" title={tr('Nenhum pedido ainda')} text={tr('Peça oração ou um louvor. Quando for lido no ar, aparece aqui.')} /></div>
          ) : (
            <div className="card">
              {mine.map(r => (
                <div key={r.id} className="list-row">
                  <Icon name={r.kind === 'oracao' ? 'praying' : 'music'} size={20} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span className="list-row-title"><span className="truncate">{r.text}</span></span>
                    <span className="list-row-meta radio-mine-meta">{r.kind === 'oracao' ? tr('Oração') : tr('Louvor')}{r.dedication ? ` · ${forWho(r.dedication)}` : ''} · {timeAgo(r.createdAt)}</span>
                  </span>
                  <span className={`radio-status${r.status === 'read' ? ' is-read' : ''}`}>{r.status === 'read' ? tr('Lido no ar') : tr('Enviado')}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {asking && <RadioRequestDialog kind={asking} onClose={() => setAsking(null)} onSent={loadMine} />}
    </div>
  );
};

export default Radio;
