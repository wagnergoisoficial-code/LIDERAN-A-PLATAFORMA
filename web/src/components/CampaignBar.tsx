import React from 'react';
import { money } from '../lib/format';
import { tr } from '../lib/i18n';

export interface Campaign {
  id: string;
  title: string;
  description?: string | null;
  goalCents: number;
  raisedCents: number;
  endsAt?: string | null;
  closedAt?: string | null;
}

const daysLeft = (endsAt?: string | null) => {
  if (!endsAt) return null;
  const days = Math.ceil((new Date(endsAt).getTime() - Date.now()) / 86400000);
  return days < 0 ? tr('Prazo terminado') : days === 0 ? tr('Último dia') : days === 1 ? tr('Falta 1 dia') : tr('Faltam {0} dias', days);
};

/** Termómetro de uma campanha: quanto já entrou, a meta e quanto falta. */
const CampaignBar: React.FC<{ campaign: Campaign; currency: string; compact?: boolean }> = ({ campaign, currency, compact }) => {
  const pct = campaign.goalCents ? Math.min(100, Math.round((campaign.raisedCents / campaign.goalCents) * 100)) : 0;
  const reached = campaign.raisedCents >= campaign.goalCents;
  const left = daysLeft(campaign.endsAt);
  return (
    <div className={`campaign${compact ? ' is-compact' : ''}${reached ? ' is-reached' : ''}`}>
      <div className="campaign-head">
        <span className="campaign-title">{campaign.title}</span>
        <span className="campaign-pct">{reached ? tr('Meta batida!') : `${pct}%`}</span>
      </div>
      {!compact && campaign.description && <p className="campaign-desc">{campaign.description}</p>}
      <div className="campaign-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
        aria-label={tr('{0}: {1}% da meta', campaign.title, pct)}>
        <span style={{ width: `${Math.max(pct, 2)}%` }} />
      </div>
      <div className="campaign-meta">
        <span><strong>{money(campaign.raisedCents / 100, currency)}</strong> {tr('de {0}', money(campaign.goalCents / 100, currency))}</span>
        {left && <span>{left}</span>}
      </div>
    </div>
  );
};

export default CampaignBar;
