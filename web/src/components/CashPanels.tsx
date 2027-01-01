import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { money } from '../lib/format';
import { DonationConfig, loadDonations } from '../lib/donations';
import { tr } from '../lib/i18n';

// Pede à janela de doar para abrir (os painéis do caixa também levam a doar)
export const OPEN_DONATE_EVENT = 'fourux-open-donate';

/**
 * Dois painéis acima do "Doar", na Comunidade: o valor em caixa e a meta. Só aparecem se a tesouraria ligou
 * "Mostrar o caixa". No feed não há valores: lá, o primeiro assunto são as pessoas.
 */
const CashPanels: React.FC = () => {
  const { user } = useAuth();
  const [config, setConfig] = useState<DonationConfig | null>(null);

  useEffect(() => {
    if (!user?.churchId) return;
    let alive = true;
    loadDonations().then(c => { if (alive) setConfig(c); });
    return () => { alive = false; };
  }, [user?.churchId]);

  const balance = config?.balance;
  if (!user?.churchId || !balance) return null;
  const currency = config!.currency || 'USD';
  const goal = balance.goalCents;
  const progress = goal ? Math.min(Math.max(balance.cents / goal, 0), 1) : 0;
  const open = () => window.dispatchEvent(new Event(OPEN_DONATE_EVENT));

  return (
    <button type="button" className="cash-panels" onClick={open}
      aria-label={goal ? tr('Em caixa {0}, meta {1}. Doar', money(balance.cents / 100, currency, 0), money(goal / 100, currency, 0)) : tr('Em caixa {0}. Doar', money(balance.cents / 100, currency, 0))}>
      <span className="cash-panel">
        <span className="cash-panel-label">{tr('Em caixa')}</span>
        <strong className="cash-panel-value">{money(balance.cents / 100, currency, 0)}</strong>
      </span>
      {goal ? (
        <span className="cash-panel is-goal">
          <span className="cash-panel-label">{tr('Meta')}</span>
          <strong className="cash-panel-value">{money(goal / 100, currency, 0)}</strong>
        </span>
      ) : null}
      {goal ? <span className="cash-bar" aria-hidden="true"><span style={{ width: `${progress * 100}%` }} /></span> : null}
    </button>
  );
};

export default CashPanels;
