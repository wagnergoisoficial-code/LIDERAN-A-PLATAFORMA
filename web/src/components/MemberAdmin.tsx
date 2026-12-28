import React, { useState } from 'react';
import UIkit from 'uikit';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Modal from './Modal';
import { MenuAction } from './MoreMenu';
import MemberProtection, { ProtectedMember } from './MemberProtection';
import { todayInput } from './GuardianFields';
import PasswordLinkModal from './PasswordLink';
import { tr } from '../lib/i18n';

export interface ManagedMember extends ProtectedMember {
  email?: string;
  title?: string | null;
  location?: string | null;
  birthDate?: string | null;
  profileImage?: string | null;
}

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

/** Editar os dados de um membro (nome, função, nascimento e localização). */
export const MemberEditModal: React.FC<{ churchId: string; member: ManagedMember; onClose: () => void; onSaved: () => void }> = ({ churchId, member, onClose, onSaved }) => {
  const [form, setForm] = useState({
    name: member.name || '',
    title: member.title || '',
    location: member.location || '',
    birthDate: member.birthDate ? String(member.birthDate).slice(0, 10) : '',
  });
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm(prev => ({ ...prev, [key]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateChurchMember(churchId, member.id, { ...form, birthDate: form.birthDate || null });
      notify(tr('Dados atualizados'), 'success');
      onSaved();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível atualizar'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={tr('Editar {0}', member.name)} onClose={onClose} width={480} onSubmit={save}>
      <div className="form-grid">
        <div className="is-wide">
          <label className="form-label" htmlFor="admin-name">{tr('Nome')}</label>
          <input id="admin-name" className="form-input" type="text" value={form.name} onChange={set('name')} required data-autofocus />
        </div>
        <div>
          <label className="form-label" htmlFor="admin-title">{tr('Título ou função')}</label>
          <input id="admin-title" className="form-input" type="text" placeholder={tr('Ex.: Diácono')} value={form.title} onChange={set('title')} />
        </div>
        <div>
          <label className="form-label" htmlFor="admin-birth">{tr('Data de nascimento')}</label>
          <input id="admin-birth" className="form-input" type="date" max={todayInput()} value={form.birthDate} onChange={set('birthDate')} />
        </div>
        <div className="is-wide">
          <label className="form-label" htmlFor="admin-location">{tr('Localização')}</label>
          <input id="admin-location" className="form-input" type="text" placeholder={tr('Ex.: Matola')} value={form.location} onChange={set('location')} />
        </div>
      </div>
      <div className="form-btn-row">
        <button type="button" className="form-btn" onClick={onClose}>{tr('Cancelar')}</button>
        <button type="submit" className="form-btn primary" disabled={saving}>
          {saving ? <><span uk-spinner="ratio: 0.5"></span> {tr('Salvando…')}</> : tr('Salvar')}
        </button>
      </div>
    </Modal>
  );
};

// O que o líder pode fazer com a conta, dito pelo estado dela
const accessLabel = (member: ManagedMember) =>
  member.status === 'pending_authorization' ? tr('Autorizar cadastro')
    : member.status === 'suspended' || member.status === 'blocked' ? tr('Reativar ou bloquear')
    : tr('Suspender ou bloquear');

interface Options {
  churchId: string;
  // Só o criador da comunidade (ou um administrador) torna alguém líder
  canChangeRole?: boolean;
  // Secretaria: só editar os dados
  editOnly?: boolean;
  // Depois de editar, suspender, tornar líder ou remover: a página recarrega os dados
  onChanged: () => void;
}

/**
 * Poderes do líder sobre um membro: editar dados, suspender ou bloquear (por dias), reativar,
 * autorizar menores, tornar líder e remover. Devolve as ações para o menu "Gerir" e os diálogos.
 */
export const useMemberAdmin = ({ churchId, canChangeRole, editOnly, onChanged }: Options) => {
  const { user } = useAuth();
  const [editing, setEditing] = useState<ManagedMember | null>(null);
  const [protecting, setProtecting] = useState<ManagedMember | null>(null);
  const [resetting, setResetting] = useState<ManagedMember | null>(null);

  const remove = async (member: ManagedMember) => {
    if (!confirm(tr('Remover {0} da comunidade?', member.name))) return;
    try {
      await api.removeMemberFromChurch(churchId, member.id);
      notify(tr('{0} foi removido da comunidade', member.name), 'success');
      onChanged();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível remover'));
    }
  };

  const changeRole = async (member: ManagedMember) => {
    const leader = member.role === 'leader';
    const question = leader
      ? tr('Tirar a liderança de {0}? Continua membro da comunidade.', member.name)
      : tr('Tornar {0} líder? Vai poder gerenciar os membros, ler as conversas privadas e moderar a comunidade.', member.name);
    if (!confirm(question)) return;
    try {
      await api.setMemberRole(churchId, member.id, leader ? 'member' : 'leader');
      notify(leader ? tr('{0} deixou de ser líder', member.name) : tr('{0} agora é líder', member.name), 'success');
      onChanged();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível mudar a liderança'));
    }
  };

  const actionsFor = (member: ManagedMember): MenuAction[] => {
    const isMe = member.id === user?.id;
    const actions: MenuAction[] = [{ label: tr('Editar dados'), icon: 'pencil', onSelect: () => setEditing(member) }];
    // Recuperar a senha: a secretaria gera só para jovens; a liderança, para jovens e líderes
    if (!isMe && (member.role === 'member' || (!editOnly && member.role === 'leader'))) {
      actions.push({ label: tr('Gerar link de nova senha'), icon: 'lock', onSelect: () => setResetting(member) });
    }
    if (isMe || editOnly) return actions;
    actions.push({ label: accessLabel(member), icon: 'shield', onSelect: () => setProtecting(member) });
    if (canChangeRole && member.role !== 'admin' && !member.isMinor && member.status === 'active') {
      actions.push({ label: member.role === 'leader' ? tr('Tirar de líder') : tr('Tornar líder'), icon: 'user-plus', onSelect: () => changeRole(member) });
    }
    actions.push({ label: tr('Remover da comunidade'), icon: 'trash', danger: true, onSelect: () => remove(member) });
    return actions;
  };

  const modals = (
    <>
      {editing && (
        <MemberEditModal churchId={churchId} member={editing} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); onChanged(); }} />
      )}
      {resetting && <PasswordLinkModal userId={resetting.id} name={resetting.name} onClose={() => setResetting(null)} />}
      {protecting && (
        <MemberProtection churchId={churchId} canChangeRole={canChangeRole} member={protecting}
          onClose={() => setProtecting(null)}
          onChanged={updated => { setProtecting(updated); onChanged(); }} />
      )}
    </>
  );

  return { actionsFor, modals };
};
