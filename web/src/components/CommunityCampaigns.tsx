import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import CampaignBar, { Campaign } from './CampaignBar';
import { tr } from '../lib/i18n';

/** Campanhas abertas da comunidade, com o termómetro. Para doar, o botão "Doar" no topo. */
const CommunityCampaigns: React.FC = () => {
  const [data, setData] = useState<{ currency: string; campaigns: Campaign[] } | null>(null);
  useEffect(() => { api.getActiveCampaigns().then(res => setData(res.data)).catch(() => setData(null)); }, []);
  if (!data?.campaigns.length) return null;
  return (
    <section className="section" aria-labelledby="hub-campaigns">
      <div className="section-head">
        <h2 id="hub-campaigns" className="list-label">{tr('Campanhas')}</h2>
        <span className="list-row-meta">{tr('Para ajudar, toque em “Doar” no topo')}</span>
      </div>
      <div className="card">
        {data.campaigns.map(c => <div key={c.id} className="campaign-row"><CampaignBar campaign={c} currency={data.currency} /></div>)}
      </div>
    </section>
  );
};

export default CommunityCampaigns;
