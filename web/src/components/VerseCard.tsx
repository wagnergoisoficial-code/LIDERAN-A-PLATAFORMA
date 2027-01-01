import React, { useCallback, useEffect, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../services/api';
import { flameChanged } from './Flame';
import Avatar from './Avatar';
import Icon from './Icon';
import { tr } from '../lib/i18n';

// Versículo do dia no feed: um cartão só para todos, no lugar de cada um publicar o mesmo versículo.
// "Amém, li" é a mesma leitura da missão da Chama Viva: quem diz aqui já leu lá.
interface VerseState {
  day: string;
  verse: { reference: string; text: string } | null;
  mine: boolean;
  count: number;
  people: { id: string; name: string; profileImage?: string | null }[];
}

const VerseCard: React.FC = () => {
  const [data, setData] = useState<VerseState | null>(null);
  const [saving, setSaving] = useState(false);
  const load = useCallback(() => { api.getVerseCard().then(res => setData(res.data || null)).catch(() => {}); }, []);
  useEffect(() => {
    load();
    window.addEventListener('fourux:flame', load);
    return () => window.removeEventListener('fourux:flame', load);
  }, [load]);

  if (!data?.verse) return null;

  const amen = async () => {
    setSaving(true);
    try {
      await api.flameVerse();
      flameChanged(); // a Chama Viva, o "Meu dia" e este cartão atualizam
    } catch (err: any) {
      UIkit.notification({ message: err.message || tr('Não foi possível guardar'), status: 'danger', pos: 'top-right' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="card verse-card" aria-labelledby="verse-card-title">
      <h2 id="verse-card-title" className="verse-card-label"><Icon name="book" size={16} /> {tr('Versículo do dia')}</h2>
      <blockquote className="verse-card-text">{`“${data.verse.text}”`}</blockquote>
      <p className="verse-card-ref">{data.verse.reference}</p>
      <div className="verse-card-foot">
        {data.people.length > 0 && (
          <span className="verse-card-people" aria-hidden="true">
            {data.people.map(p => <Avatar key={p.id} name={p.name} profileImage={p.profileImage} size={30} />)}
          </span>
        )}
        <span className="verse-card-count">
          {data.count === 0 ? tr('Comece você') : data.count === 1 ? tr('1 jovem já leu') : tr('{0} jovens já leram', data.count)}
        </span>
        {data.mine ? (
          <span className="verse-card-done"><Icon name="check" size={18} strokeWidth={2.5} /> {tr('Amém')}</span>
        ) : (
          <button type="button" className="uk-button uk-button-primary" disabled={saving} onClick={amen}>{tr('Amém, li')}</button>
        )}
      </div>
    </section>
  );
};

export default VerseCard;
