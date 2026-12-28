import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import UIkit from 'uikit';
import { api } from '../services/api';
import Avatar from './Avatar';
import Icon from './Icon';
import Modal from './Modal';
import MoreMenu from './MoreMenu';
import EmptyState from './EmptyState';
import GuardianFields, { EMPTY_GUARDIAN, GuardianDraft, guardianPayload, isMinorDate, todayInput } from './GuardianFields';
import { statusLabel } from './MemberProtection';
import { useMemberAdmin } from './MemberAdmin';
import { cargoLabel } from '../lib/cargos';
import { tr, trx, LOCALE } from '../lib/i18n';

interface ChurchMembersProps {
  churchId: string;
  churchName: string;
  // Só o criador da comunidade (ou um administrador) torna alguém líder
  canChangeRoles?: boolean;
  // Secretaria: cadastra e edita dados; suspender, bloquear e remover ficam com a liderança
  editOnly?: boolean;
}

const emptyForm = { name: '', email: '', password: '', confirmPassword: '', birthDate: '', title: '', location: '' };
const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

// "12/04/1998 · 28 anos" (a data de nascimento não tem hora: lê-se em UTC)
const bornLabel = (birthDate?: string | null) => {
  if (!birthDate) return '—';
  const birth = new Date(birthDate);
  const now = new Date();
  const age = now.getFullYear() - birth.getUTCFullYear()
    - (now.getMonth() < birth.getUTCMonth() || (now.getMonth() === birth.getUTCMonth() && now.getDate() < birth.getUTCDate()) ? 1 : 0);
  return tr('{0} · {1} anos', birth.toLocaleDateString(LOCALE, { timeZone: 'UTC' }), age);
};

const ADD_FIELDS = [
  { label: tr('Nome'), name: 'name', type: 'text', placeholder: tr('Nome completo'), required: true, autoComplete: 'off' },
  { label: tr('E-mail'), name: 'email', type: 'email', placeholder: tr('email@exemplo.com'), required: true, autoComplete: 'off' },
  { label: tr('Senha'), name: 'password', type: 'password', placeholder: tr('8+ caracteres, maiúscula e número'), required: true, autoComplete: 'new-password' },
  { label: tr('Confirmar senha'), name: 'confirmPassword', type: 'password', placeholder: tr('Repita a senha'), required: true, autoComplete: 'new-password' },
  { label: tr('Data de nascimento'), name: 'birthDate', type: 'date', placeholder: '', required: true, autoComplete: 'off' },
  { label: tr('Título ou função'), name: 'title', type: 'text', placeholder: tr('Ex.: Diácono'), required: false, autoComplete: 'off' },
];

// Painel do líder: membros da comunidade, com cadastro, edição, proteção e remoção
const ChurchMembers: React.FC<ChurchMembersProps> = ({ churchId, canChangeRoles, editOnly }) => {
  const [members, setMembers] = useState<any[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addForm, setAddForm] = useState({ ...emptyForm });
  const [addLoading, setAddLoading] = useState(false);
  const [guardian, setGuardian] = useState<GuardianDraft>({ ...EMPTY_GUARDIAN });

  const loadMembers = async () => {
    setLoadingMembers(true);
    try {
      const response = await api.getChurchMembers(churchId);
      if (response.success) setMembers(Array.isArray(response.data) ? response.data : response.data.users || []);
    } catch {
      notify(tr('Não foi possível carregar os membros'));
    } finally {
      setLoadingMembers(false);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { loadMembers(); }, [churchId]);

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
        setAddForm({ ...emptyForm });
        setGuardian({ ...EMPTY_GUARDIAN });
        setShowAddModal(false);
        loadMembers();
      }
    } catch (err: any) {
      notify(err.message || tr('Não foi possível cadastrar o membro'));
    } finally {
      setAddLoading(false);
    }
  };

  const admin = useMemberAdmin({ churchId, canChangeRole: canChangeRoles, editOnly, onChanged: loadMembers });

  const pendingCount = members.filter(m => m.status === 'pending_authorization').length;

  return (
    <section aria-labelledby="members-title">
      <div className="section-head">
        <h2 id="members-title" className="list-label">{tr('Membros{0}', members.length ? ` · ${members.length}` : '')}</h2>
        <button type="button" onClick={() => setShowAddModal(true)} className="uk-button uk-button-primary uk-button-small">
          <Icon name="user-plus" size={16} /> {tr('Novo membro')}
        </button>
      </div>

      {pendingCount > 0 && (
        <p className="protected-note" style={{ marginBottom: '10px', borderRadius: 'var(--radius)' }}>
          <Icon name="lock" size={16} />
          {pendingCount === 1 ? tr('1 menor aguarda a autorização dos pais.') : tr('{0} menores aguardam a autorização dos pais.', pendingCount)}{' '}
          {editOnly ? tr('A liderança confirma em “Gerir” → “Autorizar cadastro”.') : tr('Use “Gerir” → “Autorizar cadastro” para confirmar.')}
        </p>
      )}

      {loadingMembers ? (
        <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>
      ) : members.length === 0 ? (
        <div className="card"><EmptyState icon="users" title={tr('Ainda não há membros')} text={tr('Toque em "Novo membro" ou envie o link de convite.')} /></div>
      ) : (
        <div className="card table-scroll">
          <table className="data-table members-table">
            <thead>
              <tr>
                <th scope="col">{tr('Nome')}</th>
                <th scope="col">{tr('E-mail')}</th>
                <th scope="col">{tr('Nascimento')}</th>
                <th scope="col">{tr('Situação')}</th>
                <th scope="col"><span className="visually-hidden">{tr('Ações')}</span></th>
              </tr>
            </thead>
            <tbody>
              {members.map((member: any) => (
                <tr key={member.id}>
                  <td>
                    <Link to={`/profile/${member.id}`} style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--text)', fontWeight: 600, minWidth: '180px' }}>
                      <Avatar name={member.name} profileImage={member.profileImage} size={32} />
                      <span>
                        {member.name}
                        {member.title && <span className="list-row-meta" style={{ display: 'block', fontWeight: 400 }}>{member.title}</span>}
                        {/* No celular, a situação vem aqui embaixo do nome (as outras colunas somem e o Gerir fica à vista) */}
                        <span className="members-mobile-meta">
                          {member.status && member.status !== 'active' ? <span className="tag">{statusLabel(member)}</span> : null}
                          {member.role === 'leader' && <span className="tag">{tr('Líder')}</span>}
                          {member.cargo && <span className="tag">{cargoLabel(member.cargo)}</span>}
                          {member.isMinor && <span className="tag">{tr('Menor')}</span>}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td className="muted">{member.email}</td>
                  <td className="muted" style={{ whiteSpace: 'nowrap' }}>{bornLabel(member.birthDate)}</td>
                  <td>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px' }}>
                      {member.status && member.status !== 'active'
                        ? <span className="tag">{statusLabel(member)}</span>
                        : <span className="muted">{statusLabel(member)}</span>}
                      {member.role === 'leader' && <span className="tag">{tr('Líder')}</span>}
                      {member.cargo && <span className="tag">{cargoLabel(member.cargo)}</span>}
                      {member.isMinor && <span className="tag">{tr('Menor')}</span>}
                    </div>
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <MoreMenu actions={admin.actionsFor(member)} buttonLabel={tr('Gerir')} heading={member.name} sheetOnMobile label={tr('Gerir {0}', member.name)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showAddModal && (
        <Modal title={tr('Novo membro')} onClose={() => setShowAddModal(false)} width={600} onSubmit={handleAddSubmit}>
          <div className="form-grid">
            {ADD_FIELDS.map((f, i) => (
              <div key={f.name}>
                <label className="form-label" htmlFor={`member-${f.name}`}>{f.label}{!f.required && <span className="faint" style={{ fontWeight: 400 }}> {tr('(opcional)')}</span>}</label>
                <input id={`member-${f.name}`} className="form-input" type={f.type} name={f.name} placeholder={f.placeholder} autoComplete={f.autoComplete}
                  value={(addForm as any)[f.name]} onChange={e => setAddForm(prev => ({ ...prev, [f.name]: e.target.value }))}
                  minLength={f.type === 'password' ? 8 : undefined} max={f.type === 'date' ? todayInput() : undefined}
                  required={f.required} {...(i === 0 ? { 'data-autofocus': true } : {})} />
              </div>
            ))}
            <div className="is-wide">
              <label className="form-label" htmlFor="member-location">{trx('Localização {0}', <span className="faint" style={{ fontWeight: 400 }}>{tr('(opcional)')}</span>)}</label>
              <input id="member-location" className="form-input" type="text" placeholder={tr('Ex.: Matola')} value={addForm.location}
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
              {addLoading ? <><span uk-spinner="ratio: 0.5"></span> {tr('Cadastrando…')}</> : tr('Cadastrar membro')}
            </button>
          </div>
        </Modal>
      )}

      {admin.modals}
    </section>
  );
};

export default ChurchMembers;
