import React, { useEffect, useMemo, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import Avatar from '../../components/Avatar';
import Icon from '../../components/Icon';
import MoreMenu from '../../components/MoreMenu';
import PageHeader from '../../components/PageHeader';
import EmptyState from '../../components/EmptyState';
import CongregationRanking from '../../components/CongregationRanking';
import Modal from '../../components/Modal';
import { tr, trx } from '../../lib/i18n';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

interface Congregation { id: string; name: string; members: number; scoreWithId?: string | null }
interface Member { id: string; name: string; profileImage?: string; status?: string; cargo?: string | null; congregationId?: string | null }

/** Secretaria: as igrejas da comunidade e a igreja de cada jovem (a presença e o campeonato contam por aqui). */
const Congregations = () => {
  const { user } = useAuth();
  const [congregations, setCongregations] = useState<Congregation[] | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<string>('todos');
  const [saving, setSaving] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  // Pontuar junto com outra igreja no placar
  const [joining, setJoining] = useState<Congregation | null>(null);
  const [joinTo, setJoinTo] = useState('');

  const loadCongregations = () =>
    api.getCongregations().then(res => setCongregations(res.data.congregations || [])).catch(() => { setCongregations([]); notify(tr('Não foi possível carregar as igrejas')); });

  useEffect(() => {
    void loadCongregations();
    api.getChurchMembers(user!.churchId!)
      .then(res => setMembers((res.data || []).filter((m: Member) => (m.status || 'active') === 'active').sort((a: Member, b: Member) => a.name.localeCompare(b.name, 'pt'))))
      .catch(() => setMembers([]));
  }, [user]);

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const m of members) map[m.congregationId || ''] = (map[m.congregationId || ''] || 0) + 1;
    return map;
  }, [members]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setAdding(true);
    try {
      await api.createCongregation(name);
      setName('');
      await loadCongregations();
      setVersion(v => v + 1);
      notify(tr('Igreja criada'), 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível criar a igreja'));
    } finally {
      setAdding(false);
    }
  };

  const rename = async (c: Congregation) => {
    const next = prompt(tr('Novo nome da igreja'), c.name);
    if (!next || next.trim() === c.name) return;
    try {
      await api.renameCongregation(c.id, next);
      await loadCongregations();
      setVersion(v => v + 1);
      notify(tr('Igreja atualizada'), 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível renomear'));
    }
  };

  const saveJoin = async () => {
    if (!joining) return;
    try {
      await api.setCongregationScoreWith(joining.id, joinTo || null);
      await loadCongregations();
      notify(joinTo ? tr('Agora pontuam juntas no placar') : tr('Agora pontua sozinha'), 'success');
      setJoining(null);
    } catch (err: any) {
      notify(err.message || tr('Não foi possível mudar o placar'));
    }
  };
  const nameOf = (id?: string | null) => congregations?.find(x => x.id === id)?.name || '';

  const remove = async (c: Congregation) => {
    if (!confirm(tr('Apagar a igreja "{0}"? Os {1} jovens dela ficam sem igreja e o auxiliar dela perde o cargo. As chamadas não se apagam.', c.name, counts[c.id] || 0))) return;
    try {
      await api.deleteCongregation(c.id);
      setMembers(list => list.map(m => (m.congregationId === c.id ? { ...m, congregationId: null, cargo: m.cargo === 'auxiliar' ? null : m.cargo } : m)));
      if (filter === c.id) setFilter('todos');
      await loadCongregations();
      setVersion(v => v + 1);
      notify(tr('Igreja apagada'), 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível apagar'));
    }
  };

  const assign = async (m: Member, congregationId: string) => {
    setSaving(m.id);
    try {
      const res = await api.setMemberCongregation(m.id, congregationId || null);
      setMembers(list => list.map(x => (x.id === m.id ? { ...x, congregationId: res.data.congregationId, cargo: res.data.cargo } : x)));
      setVersion(v => v + 1);
    } catch (err: any) {
      notify(err.message || tr('Não foi possível mudar a igreja'));
    } finally {
      setSaving(null);
    }
  };

  const shown = members.filter(m => (filter === 'todos' ? true : filter === 'sem' ? !m.congregationId : m.congregationId === filter));
  const without = counts[''] || 0;

  return (
    <div>
      <PageHeader title={tr('Igrejas')} subtitle={tr('As igrejas da comunidade. Cada jovem pertence a uma: a presença e o campeonato contam por igreja.')} />

      <section aria-labelledby="cong-title" className="section">
        <h2 id="cong-title" className="list-label">{trx('Igrejas · {0}', congregations?.length ?? 0)}</h2>
        <div className="card">
          {congregations === null ? (
            <div className="loading-block"><span uk-spinner="ratio: 0.8"></span></div>
          ) : congregations.length === 0 ? (
            <EmptyState icon="home" title={tr('Ainda não há igrejas')} text={tr('Crie uma para cada igreja da comunidade. Ex.: UMADBRÁS Sede, UMADBRÁS Waterbury, UMADBRÁS Chicopee.')} />
          ) : congregations.map(c => (
            <div key={c.id} className="list-row">
              <span className="cong-icon" aria-hidden="true"><Icon name="home" size={18} /></span>
              <span className="list-row-body">
                <span className="list-row-title"><span>{c.name}</span></span>
                <span className="list-row-meta" style={{ display: 'block', whiteSpace: 'normal' }}>
                  {counts[c.id] || 0} {(counts[c.id] || 0) === 1 ? tr('jovem') : tr('jovens')}
                  {c.scoreWithId && nameOf(c.scoreWithId) && <> {trx('· pontua junto com {0}', <strong>{nameOf(c.scoreWithId)}</strong>)}</>}
                </span>
              </span>
              <MoreMenu label={tr('Opções da igreja {0}', c.name)} actions={[
                { label: tr('Renomear'), icon: 'pencil', onSelect: () => void rename(c) },
                { label: tr('Pontuar junto com…'), icon: 'award', onSelect: () => { setJoining(c); setJoinTo(c.scoreWithId || ''); } },
                { label: tr('Apagar'), icon: 'trash', danger: true, onSelect: () => void remove(c) },
              ]} />
            </div>
          ))}
          <form className="cong-add" onSubmit={add}>
            <label className="visually-hidden" htmlFor="cong-name">{tr('Nome da nova igreja')}</label>
            <input id="cong-name" className="form-input" placeholder={tr('Nome da igreja (ex.: UMADBRÁS Chicopee)')} maxLength={60}
              value={name} onChange={e => setName(e.target.value)} />
            <button type="submit" className="uk-button uk-button-primary" disabled={adding || !name.trim()}>
              <Icon name="plus" size={18} /> {tr('Adicionar')}
            </button>
          </form>
        </div>
      </section>

      {joining && (
        <Modal title={tr('Placar de {0}', joining.name)} onClose={() => setJoining(null)} width={420}
          footer={<button type="button" className="uk-button uk-button-primary" onClick={() => void saveJoin()}>{tr('Salvar')}</button>}>
          <p className="form-hint" style={{ marginTop: 0 }}>{tr('Os pontos dela somam com a outra igreja numa linha só do placar. Os jovens continuam nesta igreja.')}</p>
          <div className="join-options" role="radiogroup" aria-label={tr('Pontuar junto com')}>
            <label className="join-option"><input type="radio" name="join" checked={!joinTo} onChange={() => setJoinTo('')} /> {tr('Pontua sozinha')}</label>
            {congregations?.filter(x => x.id !== joining.id && !x.scoreWithId).map(x => (
              <label key={x.id} className="join-option"><input type="radio" name="join" checked={joinTo === x.id} onChange={() => setJoinTo(x.id)} /> {tr('Junto com {0}', x.name)}</label>
            ))}
          </div>
        </Modal>
      )}

      {!!congregations?.length && (
        <section aria-labelledby="cong-members" className="section">
          <div className="section-head">
            <h2 id="cong-members" className="list-label">{tr('A igreja de cada jovem')}</h2>
          </div>
          <p className="form-hint" style={{ marginTop: 0 }}>
            {tr('O jovem também pode escolher a sua igreja na página da Comunidade (só uma vez). Para fazer a chamada de uma igreja, dê a alguém dela o cargo de auxiliar da secretaria em Cargos.')}
          </p>
          <div className="bible-segment cong-filter" role="tablist" aria-label={tr('Mostrar')}>
            {[['todos', tr('Todos {0}', members.length)], ['sem', tr('Sem igreja {0}', without)], ...congregations.map(c => [c.id, `${c.name} ${counts[c.id] || 0}`])].map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={filter === id} className={`bible-segment-btn${filter === id ? ' is-active' : ''}`} onClick={() => setFilter(id)}>
                {label}
              </button>
            ))}
          </div>
          <div className="card">
            {shown.length === 0 ? (
              <p className="list-empty">{filter === 'sem' ? tr('Todos os jovens já têm igreja.') : tr('Ninguém aqui.')}</p>
            ) : shown.map(m => (
              <div key={m.id} className="list-row">
                <Avatar name={m.name} profileImage={m.profileImage} size={36} />
                <span className="list-row-body">
                  <span className="list-row-title"><span className="truncate">{m.name}</span></span>
                  {m.cargo === 'auxiliar' && <span className="list-row-meta" style={{ display: 'block' }}>{tr('Auxiliar da secretaria')}</span>}
                </span>
                <select className="form-input cong-select" aria-label={tr('Igreja de {0}', m.name)} value={m.congregationId || ''}
                  disabled={saving === m.id} onChange={e => void assign(m, e.target.value)}>
                  <option value="">{tr('Sem igreja')}</option>
                  {congregations.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            ))}
          </div>
        </section>
      )}

      <CongregationRanking key={version} hideChoose />
    </div>
  );
};

export default Congregations;
