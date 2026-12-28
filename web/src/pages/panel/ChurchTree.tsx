import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import UIkit from 'uikit';
import { api } from '../../services/api';
import PageHeader from '../../components/PageHeader';
import Avatar from '../../components/Avatar';
import Icon from '../../components/Icon';
import Modal from '../../components/Modal';
import { TreePerson } from '../../components/Tree';
import { tr, trx, trData, trKey, LOCALE } from '../../lib/i18n';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

interface Node { linkId: string; gone: boolean; golden: boolean; person?: TreePerson; children: Node[] }
interface ChurchTreeData {
  month: string;
  totals: { fruits: number; golden: number; members: number; alone: number };
  roots: { person: TreePerson; total: number; reach: number; children: Node[] }[];
  alone: { person: TreePerson; answer: string }[];
  top: { person: TreePerson; fruits: number; golden: number }[];
  blocked: { id: string; reason: string | null; child: TreePerson | null; parent: TreePerson | null }[];
}
interface Target { linkId: string; name: string; parent: string }

// Motivos que o servidor grava em português quando barra um fruto
trKey('mesmo aparelho de outra conta');
trKey('mesmo e-mail de outra conta');

const monthName = (m: string) => {
  const [y, n] = m.split('-').map(Number);
  return new Date(Date.UTC(y, n - 1, 15)).toLocaleDateString(LOCALE, { month: 'long', timeZone: 'UTC' });
};

/** Um ramo da árvore: a pessoa, o estado do fruto e os frutos dela por baixo. */
const Branch: React.FC<{ node: Node; parent: string; onRemove: (t: Target) => void }> = ({ node, parent, onRemove }) => (
  <li>
    <div className="ctree-row">
      <span className={`ctree-dot${node.gone ? ' is-gone' : node.golden ? ' is-gold' : ''}`} aria-hidden="true" />
      {node.gone || !node.person ? <span className="muted">{tr('um fruto (saiu)')}</span> : (
        <Link to={`/profile/${node.person.id}`} className="ctree-name">{node.person.name}</Link>
      )}
      <span className="muted ctree-state">{node.gone ? '' : node.golden ? tr('veio ao culto') : tr('criou conta')}</span>
      <button type="button" className="ctree-remove" aria-label={tr('Remover fruto{0}', node.person ? ` ${node.person.name}` : '')}
        onClick={() => onRemove({ linkId: node.linkId, name: node.person?.name || tr('um fruto'), parent })}>
        <Icon name="trash" size={15} />
      </button>
    </div>
    {node.children.length > 0 && (
      <ul className="ctree-list">{node.children.map(c => <Branch key={c.linkId} node={c} parent={node.person?.name || tr('um fruto')} onRemove={onRemove} />)}</ul>
    )}
  </li>
);

/** Liderança: a árvore da igreja inteira, quem está sozinho e quem mais deu fruto no mês (não é ranking público). */
const ChurchTree = () => {
  const [data, setData] = useState<ChurchTreeData | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    api.getChurchTree().then(res => setData(res.data)).catch((err: any) => notify(err.message || tr('Não foi possível carregar')));
  }, []);
  useEffect(() => { load(); }, [load]);

  const remove = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await api.treeRemove(target.linkId);
      notify(tr('Fruto removido'), 'success');
      setTarget(null);
      load();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível remover'));
    } finally {
      setBusy(false);
    }
  };
  const release = async (id: string) => {
    try {
      await api.treeRelease(id);
      notify(tr('Fruto liberado'), 'success');
      load();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível liberar'));
    }
  };

  if (!data) return <div><PageHeader title={tr('Árvore da Mocidade')} /><span uk-spinner="ratio: 0.7"></span></div>;
  return (
    <div>
      <PageHeader title={tr('Árvore da Mocidade')} subtitle={tr('Só a liderança vê esta página. Os jovens veem apenas a própria árvore no perfil.')} />

      <div className="ctree-stats">
        <div><span>{tr('Frutos')}</span><strong>{data.totals.fruits}</strong></div>
        <div><span>{tr('Dourados')}</span><strong>{data.totals.golden}</strong></div>
        <div><span>{tr('Sozinhos')}</span><strong>{data.totals.alone}</strong></div>
      </div>

      <h2 className="list-label">{trx('Quem mais deu fruto em {0}', monthName(data.month))}</h2>
      <section className="card ctree-card">
        {data.top.length === 0 ? <p className="muted" style={{ margin: 0 }}>{tr('Nenhum fruto novo este mês ainda.')}</p> : (
          <ol className="ctree-top">
            {data.top.map(t => (
              <li key={t.person.id}>
                <Avatar name={t.person.name} profileImage={t.person.profileImage} size={32} />
                <Link to={`/profile/${t.person.id}`} className="ctree-name">{t.person.name}</Link>
                <span className="muted">{t.fruits} {t.fruits === 1 ? tr('fruto') : tr('frutos')}{t.golden ? (t.golden > 1 ? tr(' · {0} dourados', t.golden) : tr(' · {0} dourado', t.golden)) : ''}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <h2 className="list-label">{tr('Quem está trazendo')}</h2>
      <section className="card ctree-card">
        {data.roots.length === 0 ? <p className="muted" style={{ margin: 0 }}>{tr('Ainda não há frutos na árvore.')}</p> : data.roots.map(r => (
          <div key={r.person.id} className="ctree-root">
            <div className="ctree-root-head">
              <Avatar name={r.person.name} profileImage={r.person.profileImage} size={36} />
              <div>
                <Link to={`/profile/${r.person.id}`} className="ctree-name">{r.person.name}</Link>
                <span className="muted" style={{ display: 'block', fontSize: '13px' }}>
                  {r.total} {r.total === 1 ? tr('fruto') : tr('frutos')}{r.reach > r.total ? tr(' · alcançou {0} pessoas', r.reach) : ''}
                </span>
              </div>
            </div>
            <ul className="ctree-list">{r.children.map(c => <Branch key={c.linkId} node={c} parent={r.person.name} onRemove={setTarget} />)}</ul>
          </div>
        ))}
      </section>

      <h2 className="list-label">{tr('Sozinhos ({0})', data.alone.length)}</h2>
      <p className="muted" style={{ marginTop: 0, fontSize: '14px' }}>{tr('Sem quem os trouxe na árvore e sem frutos. Bons nomes para alguém da liderança chegar perto.')}</p>
      <section className="card ctree-card">
        {data.alone.length === 0 ? <p className="muted" style={{ margin: 0 }}>{tr('Ninguém sozinho.')}</p> : (
          <ul className="ctree-alone">
            {data.alone.map(a => (
              <li key={a.person.id}>
                <Avatar name={a.person.name} profileImage={a.person.profileImage} size={30} />
                <Link to={`/profile/${a.person.id}`} className="ctree-name">{a.person.name}</Link>
                <span className="muted">{trData(a.answer)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {data.blocked.length > 0 && (
        <>
          <h2 className="list-label">{tr('Frutos barrados ({0})', data.blocked.length)}</h2>
          <p className="muted" style={{ marginTop: 0, fontSize: '14px' }}>{tr('Conta criada no mesmo celular ou com o mesmo e-mail de outra conta. Se for de verdade (ex.: o amigo criou a conta no celular de quem o trouxe), libere.')}</p>
          <section className="card ctree-card">
            {data.blocked.map(b => (
              <div key={b.id} className="ctree-blocked">
                <div>
                  <strong>{b.child?.name || tr('Conta apagada')}</strong>
                  <span className="muted" style={{ display: 'block', fontSize: '13px' }}>{trx('trazido(a) por {0} · {1}', b.parent?.name || '—', trData(b.reason) || tr('conta repetida'))}</span>
                </div>
                <div className="tree-actions" style={{ marginTop: 0 }}>
                  <button type="button" className="uk-button uk-button-default uk-button-small" onClick={() => release(b.id)}>{tr('Liberar')}</button>
                  <button type="button" className="uk-button uk-button-default uk-button-small" onClick={() => setTarget({ linkId: b.id, name: b.child?.name || tr('esta conta'), parent: b.parent?.name || '' })}>{tr('Remover')}</button>
                </div>
              </div>
            ))}
          </section>
        </>
      )}

      {target && (
        <Modal title={tr('Remover fruto')} onClose={() => setTarget(null)} width={420}
          footer={(
            <div className="tree-actions" style={{ marginTop: 0 }}>
              <button type="button" className="uk-button uk-button-danger" disabled={busy} onClick={remove}>{tr('Remover')}</button>
              <button type="button" className="uk-button uk-button-default" onClick={() => setTarget(null)}>{tr('Cancelar')}</button>
            </div>
          )}>
          <p style={{ margin: 0 }}>{trx('Remover {0} da árvore de {1}? Se era dourado, os pontos saem.', <strong>{target.name}</strong>, target.parent)}</p>
        </Modal>
      )}
    </div>
  );
};

export default ChurchTree;
