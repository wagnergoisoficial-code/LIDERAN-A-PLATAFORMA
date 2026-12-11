import { CARGO_GROUPS, CARGO_TITLES, NO_TITLE } from '../lib/cargoTitles';

/** Opções do "Qual é o seu cargo?", agrupadas por setor (para usar dentro de um <select>). */
const CargoTitleOptions = () => (
  <>
    <option value={NO_TITLE}>Não tenho cargo</option>
    {CARGO_GROUPS.map(group => (
      <optgroup key={group} label={group}>
        {CARGO_TITLES.filter(t => t.group === group).map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
      </optgroup>
    ))}
  </>
);

export default CargoTitleOptions;
