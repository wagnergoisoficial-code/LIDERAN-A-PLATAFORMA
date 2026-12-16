import React from 'react';
import PageHeader from '../components/PageHeader';
import { useAuth } from '../context/AuthContext';
import { TreeProfile, TreeRequest, useTreeState } from '../components/Tree';

/** A minha Árvore da Mocidade: pedidos para confirmar ("Você trouxe…?") e a árvore com o convite. */
const Arvore = () => {
  const { user } = useAuth();
  const state = useTreeState();
  return (
    <div>
      <PageHeader title="Árvore da Mocidade" subtitle="Quem te trouxe é a raiz. Quem você traz vira fruto, e fica dourado quando vem ao culto." />
      {state && state.requests.length > 0 && (
        <section className="card tree-card" aria-label="Pedidos para confirmar">
          {state.requests.map(r => <TreeRequest key={r.id} request={r} />)}
        </section>
      )}
      <section className="card tree-page" style={{ padding: '4px 16px 16px' }}>
        {user && <TreeProfile userId={user.id} heading={false} />}
      </section>
    </div>
  );
};

export default Arvore;
