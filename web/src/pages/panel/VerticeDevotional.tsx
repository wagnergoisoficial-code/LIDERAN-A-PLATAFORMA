import { useComposer } from '../../components/Composer';
import PageHeader from '../../components/PageHeader';
import Icon from '../../components/Icon';

/** Vértice: escrever um devocional (aparece no feed 24 horas, com o selo do Vértice). */
const VerticeDevotional = () => {
  const { openComposer } = useComposer();
  return (
    <div>
      <PageHeader title="Devocional" subtitle="Um texto curto com um versículo, para a comunidade meditar no dia." />
      <div className="card vertice-dev">
        <span className="vertice-dev-icon" aria-hidden="true"><Icon name="book" size={28} /></span>
        <div>
          <h2 className="vertice-dev-title">Escrever o devocional de hoje</h2>
          <ul className="vertice-dev-list">
            <li>Aparece no feed por 24 horas, com o selo <strong>Devocional do Vértice</strong>.</li>
            <li>Todos recebem um aviso.</li>
            <li>Você pode tirar do feed quando quiser, e a liderança também.</li>
          </ul>
          <button type="button" className="uk-button uk-button-primary" onClick={() => openComposer('devotional')}>
            <Icon name="pencil" size={18} /> Escrever devocional
          </button>
        </div>
      </div>
    </div>
  );
};

export default VerticeDevotional;
