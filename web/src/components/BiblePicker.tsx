import React, { useMemo, useState } from 'react';
import Modal from './Modal';
import Icon from './Icon';
import { BIBLE_CATEGORIES, BOOKS_BY_LANG, BibleBook, categoryOf, findBook, nameWithChapter } from '../lib/bible';
import { tr, type Lang } from '../lib/i18n';

interface Props {
  current: { book: string; chapter: number };
  /** Língua da leitura: os nomes dos livros aparecem nela. */
  reading: Lang;
  onPick: (book: string, chapter: number) => void;
  onClose: () => void;
}

const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Escolher livro (por grupo, com cor) e depois o capítulo numa grelha de números. */
const BiblePicker: React.FC<Props> = ({ current, reading, onPick, onClose }) => {
  const [testament, setTestament] = useState<'AT' | 'NT'>(findBook(current.book)?.testament || 'NT');
  const [query, setQuery] = useState('');
  const [book, setBook] = useState<BibleBook | null>(null);

  const results = useMemo(() => {
    const q = normalize(query.trim());
    return q ? BOOKS_BY_LANG[reading].filter(b => normalize(b.name).includes(q) || normalize(b.name.replace(/^\d\s/, '')).startsWith(q)) : null;
  }, [query, reading]);

  const bookCard = (b: BibleBook) => {
    const category = categoryOf(b.id);
    return (
      <button key={b.id} type="button" className={`bible-book-card${b.id === current.book ? ' is-current' : ''}`}
        style={{ '--cat': category.color } as React.CSSProperties} onClick={() => setBook(b)}>
        <span className="bible-book-name">{b.name}</span>
        <span className="bible-book-meta">{b.chapters} {b.chapters === 1 ? tr('capítulo') : tr('capítulos')}</span>
      </button>
    );
  };

  if (book) {
    const category = categoryOf(book.id);
    return (
      <Modal title={book.name} onClose={onClose} width={560}>
        <div className="bible-picker-head">
          <button type="button" className="ghost-btn" onClick={() => setBook(null)}>
            <Icon name="chevron-left" size={18} /> {tr('Livros')}
          </button>
          <span className="bible-cat-pill" style={{ '--cat': category.color } as React.CSSProperties}>{category.name}</span>
        </div>
        <p className="bible-picker-hint">{tr('Escolha o capítulo')}</p>
        <div className="bible-chapter-grid">
          {Array.from({ length: book.chapters }, (_, i) => i + 1).map(n => (
            <button key={n} type="button" data-autofocus={n === 1 ? true : undefined}
              className={`bible-chapter-cell${book.id === current.book && n === current.chapter ? ' is-current' : ''}`}
              onClick={() => onPick(book.id, n)} aria-label={`${nameWithChapter(book.name)} ${n}`}>
              {n}
            </button>
          ))}
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={tr('Escolher livro')} onClose={onClose} width={640}>
      <div className="bible-picker-search">
        <Icon name="search" size={18} />
        <input type="search" className="uk-input" placeholder={tr('Procurar livro (ex.: Salmos, João)')} value={query}
          onChange={e => setQuery(e.target.value)} aria-label={tr('Procurar livro')} />
      </div>

      {results ? (
        results.length ? <div className="bible-book-grid">{results.map(bookCard)}</div>
          : <p className="bible-picker-hint">{tr('Nenhum livro com esse nome.')}</p>
      ) : (
        <>
          <div className="bible-segment" role="tablist" aria-label={tr('Testamento')}>
            {(['AT', 'NT'] as const).map(t => (
              <button key={t} type="button" role="tab" aria-selected={testament === t}
                className={`bible-segment-btn${testament === t ? ' is-active' : ''}`} onClick={() => setTestament(t)}>
                {t === 'AT' ? tr('Antigo Testamento') : tr('Novo Testamento')}
              </button>
            ))}
          </div>
          {BIBLE_CATEGORIES.filter(c => c.testament === testament).map(category => (
            <section key={category.id} className="bible-cat" style={{ '--cat': category.color } as React.CSSProperties}>
              <h3 className="bible-cat-title"><span className="bible-cat-dot" aria-hidden="true" />{category.name}</h3>
              <div className="bible-book-grid">
                {category.books.map(id => bookCard(findBook(id, reading)!))}
              </div>
            </section>
          ))}
        </>
      )}
    </Modal>
  );
};

export default BiblePicker;
