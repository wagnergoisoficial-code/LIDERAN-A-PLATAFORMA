import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { canOpen } from '../lib/cargos';
import { Idea, IdeasList } from '../components/Ideas';
import PageHeader from '../components/PageHeader';
import EmptyState from '../components/EmptyState';
import Icon from '../components/Icon';
import { tr } from '../lib/i18n';

/** Ideias do Vértice para todos os jovens: votar Sim ou Não e ver a resposta da liderança. */
const Ideas = () => {
  const { user } = useAuth();
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  useEffect(() => { api.getIdeas().then(res => setIdeas(res.data || [])).catch(() => setIdeas([])); }, []);
  const canPost = canOpen(user, 'vertice');

  return (
    <div className="page-narrow">
      <PageHeader title={tr('Ideias do Vértice')} subtitle={tr('O conselho jovem propõe, todos votam em segredo e a liderança responde.')}
        actions={canPost ? <Link to="/painel/vertice/ideias" className="uk-button uk-button-primary"><Icon name="plus" size={18} /> {tr('Nova ideia')}</Link> : undefined} />
      <IdeasList ideas={ideas} setIdeas={setIdeas}
        empty={<div className="card"><EmptyState icon="sparkles" title={tr('Ainda não há ideias')} text={tr('Quando o Vértice publicar uma ideia, ela aparece aqui para você votar.')} /></div>} />
    </div>
  );
};

export default Ideas;
