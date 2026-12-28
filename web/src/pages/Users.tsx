import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import UIkit from 'uikit';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCommunity } from '../lib/community';
import { plural } from '../lib/format';
import Avatar from '../components/Avatar';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import MoreMenu from '../components/MoreMenu';
import PageHeader from '../components/PageHeader';
import EmptyState from '../components/EmptyState';
import { CommunityTabs } from '../components/SectionTabs';
import { useMemberAdmin, ManagedMember } from '../components/MemberAdmin';
import { statusLabel } from '../components/MemberProtection';
import GuardianFields, { EMPTY_GUARDIAN, GuardianDraft, guardianPayload, isMinorDate, todayInput } from '../components/GuardianFields';
import { tr, trx, LOCALE } from '../lib/i18n';

interface Member extends ManagedMember {
  email: string;
  role: string;
  profileImage?: string | null;
}

interface MemberStat {
  userId: string; posts: number; comments: number; messages: number;
  total: number; percentage: number;
}

const emptyAddForm = { name: '', email: '', password: '', confirmPassword: '', birthDate: '', title: '', location: '' };
const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

const ADD_FIELDS = [
  { label: tr('Nome'), name: 'name', type: 'text', placeholder: tr('Nome completo'), required: true, autoComplete: 'off' },
  { label: tr('E-mail'), name: 'email', type: 'email', placeholder: tr('email@exemplo.com'), required: true, autoComplete: 'off' },
  { label: tr('Senha'), name: 'password', type: 'password', placeholder: tr('8+ caracteres, maiúscula e número'), required: true, autoComplete: 'new-password' },
  { label: tr('Confirmar senha'), name: 'confirmPassword', type: 'password', placeholder: tr('Repita a senha'), required: true, autoComplete: 'new-password' },
  { label: tr('Data de nascimento'), name: 'birthDate', type: 'date', placeholder: '', required: true, autoComplete: 'off' },
  { label: tr('Título ou função'), name: 'title', type: 'text', placeholder: tr('Ex.: Diácono'), required: false, autoComplete: 'off' },
];

const Users = () => {
  const { user } = useAuth();
  const { community } = useCommunity();
  const navigate = useNavigate();
  const isLeaderOrAdmin = user?.role === 'leader' || user?.role === 'admin';
  const churchId = user?.churchId || '';

  const [members, setMembers] = useState<Member[]>([]);
  const [stats, setStats] = useState<Record<string, MemberStat>>({});
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [addForm, setAddForm] = useState({ ...emptyAddForm });
  const [guardian, setGuardian] = useState<GuardianDraft>({ ...EMPTY_GUARDIAN });
  const [addLoading, setAddLoading] = useState(false);

  // Os líderes recebem também o estado das contas (suspensa, bloqueada, à espera dos pais)
  const loadAll = useCallback(async () => {
    try {
      const [membersRes, statsRes] = await Promise.all([
        isLeaderOrAdmin && churchId ? api.getChurchMembers(churchId) : api.getUsers(),
        churchId && isLeaderOrAdmin ? api.getChurchMemberStats(churchId) : Promise.resolve({ success: false, data: [] }),
      ]);
      if (membersRes.success) {
        const list: Member[] = Array.isArray(membersRes.data) ? membersRes.data : membersRes.data.users || [];
        setMembers([...list].sort((a, b) => a.name.localeCompare(b.name, LOCALE)));
      }
      if (statsRes.success && Array.isArray(statsRes.data)) {
        const map: Record<string, MemberStat> = {};
        statsRes.data.forEach((s: MemberStat) => { map[s.userId] = s; });
        setStats(map);
      }
    } catch {
      notify(tr('Não foi possível carregar os membros'));
    } finally {
      setLoading(false);
    }
  }, [isLeaderOrAdmin, churchId]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const admin = useMemberAdmin({ churchId, canChangeRole: !!community?.isOwner || user?.role === 'admin', onChanged: loadAll });

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addForm.password !== addForm.confirmPassword) return notify(tr('As senhas não conferem'));
    setAddLoading(true);
    try {
      const response = await api.registerMemberInChurch({
        name: addForm.name, email: addForm.email,
        password: addForm.password, confirmPassword: addForm.confirmPassword,
        churchId, birthDate: addForm.birthDate,
        title: addForm.title || undefined, location: addForm.location || undefined,
        guardian: isMinorDate(addForm.birthDate) ? guardianPayload(guardian) : undefined,
      });
      if (response.success) {
        notify(response.message || tr('Membro cadastrado'), 'success');
        setAddForm({ ...emptyAddForm });
        setGuardian({ ...EMPTY_GUARDIAN });
        setShowAddModal(false);
        loadAll();
      }
    } catch (err: any) {
      notify(err.message || tr('Não foi possível cadastrar'));
    } finally {
      setAddLoading(false);
    }
  };

  const message = async (memberId: string) => {
    try {
      const res = await api.startConversation(memberId);
      navigate(`/messages?c=${res.data.id}`);
    } catch (err: any) {
      notify(err.message || tr('Não foi possível abrir a conversa'));
    }
  };

  const filtered = members.filter(m => `${m.name} ${m.title || ''} ${m.location || ''}`.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div className="page is-medium">
      <CommunityTabs />
      <PageHeader
        title={tr('Membros')}
        subtitle={loading ? tr('Pessoas da comunidade') : tr('{0} na comunidade', plural(members.length, tr('pessoa'), tr('pessoas')))}
        actions={isLeaderOrAdmin && (
          <button type="button" className="uk-button uk-button-primary" onClick={() => setShowAddModal(true)}>
            <Icon name="user-plus" size={18} /> {tr('Novo membro')}
          </button>
        )}
      />

      <div style={{ marginBottom: '12px' }}>
        <label className="visually-hidden" htmlFor="member-search">{tr('Buscar membro')}</label>
        <input id="member-search" className="form-input" type="search" placeholder={tr('Buscar por nome, função ou cidade')} value={query} onChange={e => setQuery(e.target.value)} />
      </div>

      {loading ? (
        <div className="loading-block" role="status" aria-label={tr('Carregando membros')}><span uk-spinner="ratio: 1"></span></div>
      ) : members.length === 0 ? (
        <div className="card">
          <EmptyState icon="users" title={tr('Ainda não há membros')} text={isLeaderOrAdmin ? tr('Cadastre os jovens ou envie o link de convite que está no Painel do líder.') : undefined} />
        </div>
      ) : filtered.length === 0 ? (
        <div className="card"><p className="list-empty">{trx('Ninguém encontrado com “{0}”.', query.trim())}</p></div>
      ) : (
        <div className="card stagger">
          {filtered.map(m => {
            const stat = stats[m.id];
            const isMe = m.id === user?.id;
            const restricted = !!m.status && m.status !== 'active';
            return (
              <div key={m.id} className="list-row">
                <Link to={`/profile/${m.id}`} tabIndex={-1} aria-hidden="true"><Avatar name={m.name} profileImage={m.profileImage} size={44} /></Link>
                <span className="list-row-body">
                  <span className="list-row-title" style={{ flexWrap: 'wrap' }}>
                    <Link to={`/profile/${m.id}`} className="truncate" style={{ color: 'var(--text)' }}>{m.name}{isMe ? tr(' (você)') : ''}</Link>
                    {(m.role === 'leader' || m.role === 'admin') && <span className="tag">{m.role === 'admin' ? tr('Admin') : tr('Líder')}</span>}
                    {isLeaderOrAdmin && m.isMinor && <span className="tag">{tr('Menor')}</span>}
                    {isLeaderOrAdmin && restricted && <span className="tag">{statusLabel(m)}</span>}
                  </span>
                  <span className="list-row-meta" style={{ display: 'block' }}>
                    {[m.title, m.location].filter(Boolean).join(' · ') || (isLeaderOrAdmin ? m.email : tr('Membro'))}
                  </span>
                  {isLeaderOrAdmin && (
                    <span className="list-row-meta" style={{ display: 'block', color: 'var(--text-faint)' }}>
                      {(m.title || m.location) ? `${m.email} · ` : ''}
                      {stat ? `${plural(stat.posts, tr('publicação'), tr('publicações'))}, ${plural(stat.comments, tr('comentário'), tr('comentários'))}, ${plural(stat.messages, tr('mensagem'), tr('mensagens'))}` : tr('Sem participação ainda')}
                    </span>
                  )}
                </span>
                <span className="list-row-aside">
                  {!isMe && (
                    <button type="button" className="action-btn" aria-label={tr('Enviar mensagem para {0}', m.name)} title={tr('Enviar mensagem')} onClick={() => message(m.id)}>
                      <Icon name="messages" />
                    </button>
                  )}
                  {isLeaderOrAdmin && <MoreMenu actions={admin.actionsFor(m)} buttonLabel={tr('Gerir')} label={tr('Gerir {0}', m.name)} />}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {showAddModal && (
        <Modal title={tr('Novo membro')} onClose={() => setShowAddModal(false)} width={600} onSubmit={handleAddSubmit}>
          <div className="form-grid">
            {ADD_FIELDS.map((f, i) => (
              <div key={f.name}>
                <label className="form-label" htmlFor={`add-${f.name}`}>{f.label}{!f.required && <span className="faint" style={{ fontWeight: 400 }}> {tr('(opcional)')}</span>}</label>
                <input id={`add-${f.name}`} className="form-input" type={f.type} name={f.name} placeholder={f.placeholder} autoComplete={f.autoComplete}
                  value={(addForm as any)[f.name]} onChange={e => setAddForm(prev => ({ ...prev, [f.name]: e.target.value }))}
                  max={f.type === 'date' ? todayInput() : undefined} minLength={f.type === 'password' ? 8 : undefined}
                  required={f.required} {...(i === 0 ? { 'data-autofocus': true } : {})} />
              </div>
            ))}
            <div className="is-wide">
              <label className="form-label" htmlFor="add-location">{trx('Localização {0}', <span className="faint" style={{ fontWeight: 400 }}>{tr('(opcional)')}</span>)}</label>
              <input id="add-location" className="form-input" type="text" placeholder={tr('Ex.: Matola')} value={addForm.location}
                onChange={e => setAddForm(prev => ({ ...prev, location: e.target.value }))} />
            </div>
          </div>
          {isMinorDate(addForm.birthDate) && (
            <div style={{ marginTop: '16px' }}>
              <GuardianFields value={guardian} onChange={setGuardian} />
            </div>
          )}
          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={() => setShowAddModal(false)}>{tr('Cancelar')}</button>
            <button type="submit" className="form-btn primary" disabled={addLoading}>
              {addLoading ? <><span uk-spinner="ratio: 0.5"></span> {tr('Cadastrando…')}</> : tr('Cadastrar')}
            </button>
          </div>
        </Modal>
      )}

      {admin.modals}
    </div>
  );
};

export default Users;
