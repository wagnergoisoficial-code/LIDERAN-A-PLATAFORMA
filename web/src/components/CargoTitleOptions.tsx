import { CARGO_GROUPS, NO_TITLE, titlesFor } from '../lib/cargoTitles';
import { tr } from '../lib/i18n';

/** Opções do "Qual é o seu cargo?", agrupadas por setor (para usar dentro de um <select>). */
const CargoTitleOptions = ({ gender, exclude = [], placeholder }: { gender?: string | null; exclude?: string[]; placeholder?: string }) => {
  const titles = titlesFor(gender).filter(t => !exclude.includes(t.value));
  return (
    <>
      {placeholder ? <option value="" disabled>{placeholder}</option> : <option value={NO_TITLE}>{tr('Não tenho cargo')}</option>}
      {CARGO_GROUPS.filter(group => titles.some(t => t.group === group)).map(group => (
        <optgroup key={group} label={group}>
          {titles.filter(t => t.group === group).map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
        </optgroup>
      ))}
    </>
  );
};

export default CargoTitleOptions;
