import { CARGO_GROUPS, NO_TITLE, titlesFor } from '../lib/cargoTitles';

/** Opções do "Qual é o seu cargo?", agrupadas por setor (para usar dentro de um <select>). */
const CargoTitleOptions = ({ gender }: { gender?: string | null }) => {
  const titles = titlesFor(gender);
  return (
    <>
      <option value={NO_TITLE}>Não tenho cargo</option>
      {CARGO_GROUPS.filter(group => titles.some(t => t.group === group)).map(group => (
        <optgroup key={group} label={group}>
          {titles.filter(t => t.group === group).map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
        </optgroup>
      ))}
    </>
  );
};

export default CargoTitleOptions;
