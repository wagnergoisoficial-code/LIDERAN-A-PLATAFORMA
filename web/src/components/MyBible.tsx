import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { BIBLE_BOOKS, BibleMark, findBook, loadChapter, nameWithChapter } from '../lib/bible';
import EmptyState from './EmptyState';
import Icon from './Icon';
import { tr, type Lang } from '../lib/i18n';

type Filter = 'todos' | 'grifos' | 'anotacoes';

const order = (m: BibleMark) => BIBLE_BOOKS.findIndex(b => b.id === m.book) * 1e6 + m.chapter * 1e3 + m.verse;

/** "Minha Bíblia": tudo o que a pessoa grifou e anotou, para voltar lá com um toque. */
const MyBible: React.FC<{ reading: Lang }> = ({ reading }) => {
  const navigate = useNavigate();
  const [marks, setMarks] = useState<BibleMark[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('todos');
  const [sort, setSort] = useState<'recentes' | 'biblia'>('recentes');
  const [texts, setTexts] = useState<Record<string, string>>({});

  useEffect(() => {
    api.getBibleMarks()
      .then(res => setMarks(res.data.marks))
      .catch(err => setError(err.message || tr('Não foi possível abrir a sua Bíblia.')));
  }, []);

  const shown = useMemo(() => {
    const list = (marks || []).filter(m => (filter === 'grifos' ? m.color : filter === 'anotacoes' ? m.note : true));
    return sort === 'biblia' ? [...list].sort((a, b) => order(a) - order(b)) : list;
  }, [marks, filter, sort]);

  // Texto dos versículos mostrados (os livros já abertos ficam em memória)
  useEffect(() => {
    let alive = true;
    const missing = shown.filter(m => !texts[`${reading}.${m.book}.${m.chapter}.${m.verse}`]);
    const chapters = [...new Set(missing.map(m => `${m.book}.${m.chapter}`))];
    Promise.all(chapters.map(async key => {
      const [book, chapter] = key.split('.');
      try {
        return (await loadChapter(book, Number(chapter), reading)).map(v => [`${reading}.${key}.${v.verse}`, v.text] as const);
      } catch {
        return [];
      }
    })).then(all => {
      if (alive && all.length) setTexts(prev => ({ ...prev, ...Object.fromEntries(all.flat()) }));
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, reading]);

  if (error) return <EmptyState icon="warning" title={error} text={tr('Verifique a conexão com a internet.')} />;
  if (!marks) return <div className="loading-block" role="status" aria-label={tr('A carregar')}><span uk-spinner="ratio: 1"></span></div>;
  if (!marks.length) {
    return (
      <EmptyState icon="highlight" title={tr('A sua Bíblia ainda está em branco')}
        text={tr('Toque num versículo enquanto lê para grifar com uma cor ou escrever uma anotação. Só você vê o que marca aqui.')} />
    );
  }

  const counts = { todos: marks.length, grifos: marks.filter(m => m.color).length, anotacoes: marks.filter(m => m.note).length };

  return (
    <div className="my-bible">
      <div className="my-bible-bar">
        <div className="bible-segment" role="tablist" aria-label={tr('Mostrar')}>
          {([['todos', tr('Tudo')], ['grifos', tr('Grifos')], ['anotacoes', tr('Anotações')]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={filter === id}
              className={`bible-segment-btn${filter === id ? ' is-active' : ''}`} onClick={() => setFilter(id)}>
              {label} <span className="bible-count">{counts[id]}</span>
            </button>
          ))}
        </div>
        <label className="visually-hidden" htmlFor="my-bible-sort">{tr('Ordenar')}</label>
        <select id="my-bible-sort" className="uk-select my-bible-sort" value={sort} onChange={e => setSort(e.target.value as any)}>
          <option value="recentes">{tr('Mais recentes')}</option>
          <option value="biblia">{tr('Ordem da Bíblia')}</option>
        </select>
      </div>

      <ul className="my-bible-list">
        {shown.map(m => {
          const key = `${m.book}.${m.chapter}.${m.verse}`;
          const ref = `${nameWithChapter(findBook(m.book, reading)?.name || m.book)} ${m.chapter}:${m.verse}`;
          return (
            <li key={key}>
              <button type="button" className={`my-bible-item${m.color ? ` hl-${m.color}` : ''}`}
                onClick={() => navigate(`/biblia/${m.book}/${m.chapter}?v=${m.verse}`)}>
                <span className="my-bible-ref">
                  {m.color && <span className={`hl-dot hl-${m.color}`} aria-hidden="true" />}
                  {ref}
                </span>
                <span className="my-bible-text">{texts[`${reading}.${key}`] || '…'}</span>
                {m.note && (
                  <span className="my-bible-note"><Icon name="note" size={16} /> {m.note}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {!shown.length && <p className="bible-picker-hint">{tr('Nada aqui ainda.')}</p>}
    </div>
  );
};

export default MyBible;
