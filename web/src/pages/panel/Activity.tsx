import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import UIkit from 'uikit';
import { api } from '../../services/api';
import PageHeader from '../../components/PageHeader';
import Avatar from '../../components/Avatar';
import Icon from '../../components/Icon';
import { tr } from '../../lib/i18n';

const notify = (message: string) => UIkit.notification({ message, status: 'danger', pos: 'top-right' });

interface Person { id: string; name: string; profileImage: string | null; congregation: string | null; lastActiveAt: string | null; days: number | null }
interface ActivityData { church: string; total: number; activeToday: number; active7d: number; away3to6: Person[]; away7plus: Person[]; never: Person[] }

const daysLabel = (days: number | null) => (days === null ? tr('sem registro') : days === 1 ? tr('há 1 dia') : tr('há {0} dias', days));

/** Liderança: quem está entrando na Fourux e quem sumiu, com atalho para mandar mensagem. */
const Activity = () => {
  const navigate = useNavigate();
  const [data, setData] = useState<ActivityData | null>(null);
  const [error, setError] = useState('');
  const [showNever, setShowNever] = useState(false);

  useEffect(() => {
    api.getChurchActivity().then(res => setData(res.data)).catch((err: any) => setError(err.message || tr('Não foi possível carregar')));
  }, []);

  const message = async (id: string) => {
    try {
      const res = await api.startConversation(id);
      navigate(`/messages?c=${res.data.id}`);
    } catch (err: any) {
      notify(err.message || tr('Não foi possível abrir a conversa'));
    }
  };

  const list = (people: Person[], empty: string) => (
    <section className="card activity-card">
      {people.length === 0 ? <p className="muted" style={{ margin: 0 }}>{empty}</p> : (
        <ul className="activity-list">
          {people.map(p => (
            <li key={p.id}>
              <Avatar name={p.name} profileImage={p.profileImage} size={36} />
              <span className="activity-who">
                <Link to={`/profile/${p.id}`} className="activity-name">{p.name}</Link>
                <span className="muted">{[p.congregation, daysLabel(p.days)].filter(Boolean).join(' · ')}</span>
              </span>
              <button type="button" className="uk-button uk-button-default uk-button-small activity-msg" onClick={() => message(p.id)} aria-label={tr('Mandar mensagem para {0}', p.name)}>
                <Icon name="send" size={16} /> {tr('Mensagem')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  if (error) return <div><PageHeader title={tr('Quem está entrando')} /><p className="muted">{error}</p></div>;
  if (!data) return <div><PageHeader title={tr('Quem está entrando')} /><span uk-spinner="ratio: 0.7"></span></div>;

  return (
    <div>
      <PageHeader title={tr('Quem está entrando')} subtitle={tr('Só a liderança vê esta página. Conta os jovens ativos da comunidade.')} />

      <div className="ctree-stats">
        <div><span>{tr('Entraram hoje')}</span><strong>{data.activeToday}</strong></div>
        <div><span>{tr('Últimos 7 dias')}</span><strong>{data.active7d}</strong></div>
        <div><span>{tr('Jovens')}</span><strong>{data.total}</strong></div>
      </div>

      <h2 className="list-label">{tr('Sumiram há 3 a 6 dias · {0}', data.away3to6.length)}</h2>
      {list(data.away3to6, tr('Ninguém. A galera está entrando!'))}

      <h2 className="list-label">{tr('Sem entrar há 7 dias ou mais · {0}', data.away7plus.length)}</h2>
      {list(data.away7plus, tr('Ninguém.'))}

      {data.never.length > 0 && (
        <>
          <button type="button" className="ghost-btn activity-never" onClick={() => setShowNever(v => !v)} aria-expanded={showNever}>
            {tr('Ainda sem registro · {0}', data.never.length)} <Icon name="more" size={16} />
          </button>
          {showNever && list(data.never, '')}
        </>
      )}

      <p className="muted activity-note">
        {tr('A Fourux registra a última vez que cada jovem usou a plataforma. Para quem ainda não voltou desde que este registro começou, vale a última vez que ganhou pontos.')}
      </p>
    </div>
  );
};

export default Activity;
