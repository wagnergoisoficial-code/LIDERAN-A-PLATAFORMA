import React, { useEffect, useState } from 'react';
import { PHOTO_FILTERS, drawFiltered, filterOf, openPhoto } from '../lib/photoFilters';
import { tr } from '../lib/i18n';

/** A prévia grande com o filtro escolhido (null = foto original). */
export const useFilteredPreview = (file: Blob | null, id: string) => {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file || id === 'original') { setUrl(null); return; }
    let alive = true;
    openPhoto(file).then(img => {
      if (alive) setUrl(drawFiltered(img, filterOf(id), 1080).toDataURL('image/jpeg', 0.88));
    }).catch(() => { if (alive) setUrl(null); });
    return () => { alive = false; };
  }, [file, id]);
  return url;
};

/** A fileira de filtros, cada um com a própria foto em miniatura. */
const PhotoFilters: React.FC<{ file: Blob; value: string; onChange: (id: string) => void }> = ({ file, value, onChange }) => {
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  useEffect(() => {
    let alive = true;
    setThumbs({});
    openPhoto(file).then(img => {
      if (!alive) return;
      const next: Record<string, string> = {};
      PHOTO_FILTERS.forEach(f => { next[f.id] = drawFiltered(img, f, 144, true).toDataURL('image/jpeg', 0.8); });
      setThumbs(next);
    }).catch(() => {});
    return () => { alive = false; };
  }, [file]);

  return (
    <div className="photo-filters" role="radiogroup" aria-label={tr('Filtro da foto')}>
      {PHOTO_FILTERS.map(f => (
        <button key={f.id} type="button" role="radio" aria-checked={value === f.id} className={`photo-filter${value === f.id ? ' is-on' : ''}`} onClick={() => onChange(f.id)}>
          <span className="photo-filter-thumb">{thumbs[f.id] && <img src={thumbs[f.id]} alt="" />}</span>
          <span className="photo-filter-name">{f.name}</span>
        </button>
      ))}
    </div>
  );
};

export default PhotoFilters;
