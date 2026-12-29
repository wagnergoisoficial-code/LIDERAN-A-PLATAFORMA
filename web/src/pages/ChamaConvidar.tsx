import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import UIkit from 'uikit';
import { api } from '../services/api';
import Avatar from '../components/Avatar';
import Icon from '../components/Icon';
import PageHeader from '../components/PageHeader';
import { firstName, flameChanged } from '../components/Flame';
import { tr } from '../lib/i18n';

interface Candidate { id: string; name: string; profileImage?: string | null; available: boolean; note: string | null }
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Convidar: os jovens da comunidade, com busca por nome. Quem já está numa chama aparece, mas não dá para chamar. */
const ChamaConvidar = () => {
  const navigate = useNavigate();
  const [list, setList] = useState<Candidate[] | null>(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => { api.getFlameCandidates().then(res => setList(res.data || [])).catch(() => setList([])); }, []);
  const shown = useMemo(() => {
    const q = plain(search.trim());
    return (list || []).filter(c => !q || plain(c.name).includes(q));
  }, [list, search]);

  const invite = async (c: Candidate) => {
    setBusy(c.id);
    try {
      await api.flameInvite(c.id);
      UIkit.notification({ message: tr('Convite enviado para {0} 🔥', firstName(c.name)), status: 'success', pos: 'top-right' });
      flameChanged();
      navigate('/chama');
    } catch (err: any) {
      UIkit.notification({ message: err.message || tr('Não foi possível convidar'), status: 'danger', pos: 'top-right' });
      setBusy('');
    }
  };

  return (
    <div>
      <PageHeader title={tr('Convidar para a Chama Viva')} subtitle={tr('Escolha um amigo da comunidade. Ele recebe o convite e aceita ou recusa.')} />
      <input className="form-input flame-search" placeholder={tr('Buscar pelo nome')} aria-label={tr('Buscar pelo nome')} value={search} onChange={e => setSearch(e.target.value)} autoComplete="off" />
      <section className="card flame-people">
        {list === null ? <span uk-spinner="ratio: 0.7"></span> : shown.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>{search ? tr('Ninguém com esse nome na comunidade.') : tr('Ninguém para convidar ainda.')}</p>
        ) : shown.map(c => (
          <div key={c.id} className={`flame-person${c.available ? '' : ' is-off'}`}>
            <Avatar name={c.name} profileImage={c.profileImage} size={42} />
            <span className="flame-person-name"><strong className="truncate">{c.name}</strong>{c.note && <span className="muted">{c.note}</span>}</span>
            {/* Livre e com nota = convite já enviado (o texto da nota vem no idioma da pessoa) */}
            <button type="button" className="form-btn primary" disabled={!c.available || !!busy || !!c.note} onClick={() => invite(c)}>
              {busy === c.id ? '…' : <><Icon name="fire" size={16} /> {tr('Convidar')}</>}
            </button>
          </div>
        ))}
      </section>
    </div>
  );
};

export default ChamaConvidar;
