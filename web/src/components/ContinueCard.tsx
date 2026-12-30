import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { findBook, loadReadingLang, nameWithChapter, placeToContinue } from '../lib/bible';
import { devotionalOfToday } from '../lib/myDay';
import { DevotionalReader } from './MyDayCards';
import type { Devotional } from './FeedCards';
import Icon from './Icon';
import { tr } from '../lib/i18n';

interface Props {
  userId: string;
  devotionals: Devotional[];
  // O que a pessoa já viu (do servidor); null enquanto não chegou
  seen: Set<string> | null;
  onOpened: (id: string) => void;
  onAmen: (id: string) => void;
}

/**
 * "Continue de onde parou", logo depois dos stories: o devocional publicado hoje (até a pessoa o abrir) e o
 * capítulo da Bíblia em andamento neste aparelho. Sem nenhum dos dois, não aparece.
 */
const ContinueCard: React.FC<Props> = ({ userId, devotionals, seen, onOpened, onAmen }) => {
  const [place] = useState(placeToContinue);
  const [reading, setReading] = useState<Devotional | null>(null);
  const devotional = devotionalOfToday(devotionals, userId, seen);
  const book = place && findBook(place.book, loadReadingLang());
  if (!devotional && !book && !reading) return null;

  return (
    <>
      {(devotional || book) && (
        <nav className="continue-row" aria-label={tr('Continue de onde parou')}>
          {devotional && (
            <button type="button" className="continue-tile is-devotional" onClick={() => { onOpened(devotional.id); setReading(devotional); }}>
              <span className="continue-icon" aria-hidden="true"><Icon name="praying" size={18} /></span>
              <span className="continue-text">
                <span>{tr('Devocional de hoje')}</span>
                <strong>{devotional.title}</strong>
              </span>
              <Icon name="chevron-right" size={16} />
            </button>
          )}
          {place && book && (
            <Link className="continue-tile" to={`/biblia/${place.book}/${place.chapter}`}>
              <span className="continue-icon" aria-hidden="true"><Icon name="book" size={18} /></span>
              <span className="continue-text">
                <span>{devotional ? tr('Continue lendo') : tr('Continue de onde parou')}</span>
                <strong>{nameWithChapter(book.name)} {place.chapter}</strong>
              </span>
              <Icon name="chevron-right" size={16} />
            </Link>
          )}
        </nav>
      )}
      {reading && <DevotionalReader devotional={reading} onAmen={onAmen} onClose={() => setReading(null)} />}
    </>
  );
};

export default ContinueCard;
