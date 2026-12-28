import { useComposer } from '../../components/Composer';
import PageHeader from '../../components/PageHeader';
import Icon from '../../components/Icon';
import { tr, trx } from '../../lib/i18n';

/** Vértice: escrever um devocional (aparece no feed 24 horas, com o selo do Vértice). */
const VerticeDevotional = () => {
  const { openComposer } = useComposer();
  return (
    <div>
      <PageHeader title={tr('Devocional')} subtitle={tr('Um texto curto com um versículo, para a comunidade meditar no dia.')} />
      <div className="card vertice-dev">
        <span className="vertice-dev-icon" aria-hidden="true"><Icon name="book" size={28} /></span>
        <div>
          <h2 className="vertice-dev-title">{tr('Escrever o devocional de hoje')}</h2>
          <ul className="vertice-dev-list">
            <li>{trx('Aparece no feed por 24 horas, com o selo {0}.', <strong>{tr('Devocional do Vértice')}</strong>)}</li>
            <li>{tr('Todos recebem um aviso.')}</li>
            <li>{tr('Você pode tirar do feed quando quiser, e a liderança também.')}</li>
          </ul>
          <button type="button" className="uk-button uk-button-primary" onClick={() => openComposer('devotional')}>
            <Icon name="pencil" size={18} /> {tr('Escrever devocional')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default VerticeDevotional;
