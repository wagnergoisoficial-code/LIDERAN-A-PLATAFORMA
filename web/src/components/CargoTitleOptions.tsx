import { CARGO_GROUPS, CargoTitle, NO_TITLE, titlesFor } from '../lib/cargoTitles';
import { tr, lang } from '../lib/i18n';

/** Opções do "Qual é o seu cargo?", agrupadas por setor (para usar dentro de um <select>). */
const CargoTitleOptions = ({ gender, exclude = [], placeholder }: { gender?: string | null; exclude?: string[]; placeholder?: string }) => {
  const titles = titlesFor(gender).filter(t => !exclude.includes(t.value));
  // Em inglês as duas formas têm o mesmo nome: sem o sexo respondido, diz qual é qual (fica gravada a certa)
  const labelOf = (t: CargoTitle) =>
    lang !== 'en' || gender || !titles.some(x => x !== t && x.label === t.label) ? t.label
      : t.form === 'f' ? tr('{0} (mulher)', t.label) : tr('{0} (homem)', t.label);
  return (
    <>
      {placeholder ? <option value="" disabled>{placeholder}</option> : <option value={NO_TITLE}>{tr('Não tenho cargo')}</option>}
      {CARGO_GROUPS.filter(group => titles.some(t => t.group === group)).map(group => (
        <optgroup key={group} label={group}>
          {titles.filter(t => t.group === group).map(t => <option key={t.value} value={t.value}>{labelOf(t)}</option>)}
        </optgroup>
      ))}
    </>
  );
};

export default CargoTitleOptions;
