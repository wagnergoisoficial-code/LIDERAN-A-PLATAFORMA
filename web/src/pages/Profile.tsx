import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import UIkit from 'uikit';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { roleLabel } from '../lib/format';
import Avatar from '../components/Avatar';
import Icon from '../components/Icon';
import EmptyState from '../components/EmptyState';
import MoreMenu, { MenuAction } from '../components/MoreMenu';
import { sendReport } from '../components/ReportButton';
import { useMemberAdmin, ManagedMember } from '../components/MemberAdmin';
import { statusLabel } from '../components/MemberProtection';
import { useCommunity } from '../lib/community';
import { cargoTitleLabel, titlesOf, MAX_TITLES } from '../lib/cargoTitles';
import CargoTitleOptions from '../components/CargoTitleOptions';
import { FlameProfile } from '../components/Flame';
import { TreeProfile } from '../components/Tree';
import { BibleMedals } from '../components/ReadingPlan';
import { ProfileTags } from '../components/Tags';
import { trx, tr, LOCALE } from '../lib/i18n';

/** No meu perfil: pedir mais um cargo (até 3). A liderança aprova em Painel → Cargos. */
const AskAnotherCargo: React.FC<{ titles: string[] }> = ({ titles }) => {
  const { user, refreshUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  if (user?.cargoRequest) return <p className="form-hint cargo-ask-note">{trx('Pedido de cargo esperando a liderança: {0}', <strong>{cargoTitleLabel(user.cargoRequest)}</strong>)}</p>;
  if (titles.length >= MAX_TITLES) return null;
  if (!open) {
    return (
      <button type="button" className="link-btn cargo-ask-link" onClick={() => setOpen(true)}>
        <Icon name="plus" size={14} /> {titles.length ? tr('Pedir outro cargo') : tr('Pedir um cargo')} <span className="muted">{trx('(até {0})', MAX_TITLES)}</span>
      </button>
    );
  }
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value) return;
    setBusy(true);
    try {
      await api.requestCargoTitle(value);
      await refreshUser();
      UIkit.notification({ message: tr('Pedido enviado. A liderança vai confirmar o seu cargo.'), status: 'success', pos: 'top-right' });
      setOpen(false);
    } catch (err: any) {
      UIkit.notification({ message: err.message || tr('Não foi possível pedir o cargo'), status: 'danger', pos: 'top-right' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="cargo-ask-form" onSubmit={send}>
      <select className="form-input" aria-label={tr('Qual cargo?')} value={value} onChange={e => setValue(e.target.value)} required>
        <CargoTitleOptions gender={user?.gender} exclude={titles} placeholder={tr('Escolha o cargo')} />
      </select>
      <button type="submit" className="uk-button uk-button-primary" disabled={!value || busy}>{tr('Pedir')}</button>
      <button type="button" className="uk-button uk-button-default" onClick={() => setOpen(false)}>{tr('Cancelar')}</button>
    </form>
  );
};

interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: string;
  cargoTitle?: string | null;
  cargoTitles?: string[];
  age?: number;
  bio?: string;
  skills?: string[];
  profileImage?: string;
  backgroundTheme?: string;
  location?: string;
  title?: string;
  createdAt: string;
  socialLinks: SocialLink[];
  achievements: any[];
  churchName?: string | null;
  isBlocked?: boolean;
}

interface SocialLink { id: string; platform: string; url: string }

const SOCIAL_PLATFORMS: Record<string, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
};

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

const Profile = () => {
  const { userId } = useParams<{ userId: string }>();
  const { user: currentUser, updateUser } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [profileImagePreview, setProfileImagePreview] = useState('');
  const [saving, setSaving] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [openingChat, setOpeningChat] = useState(false);
  const [reported, setReported] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    age: '',
    bio: '',
    location: '',
    title: '',
    backgroundTheme: 'light',
    skillsText: '',
    profileImage: '',
    socialLinks: [] as { platform: string; url: string }[],
  });

  const id = userId || currentUser?.id;
  const isOwnProfile = id === currentUser?.id;
  const isLeader = currentUser?.role === 'leader' || currentUser?.role === 'admin';
  const { community } = useCommunity();
  // O líder vê o estado da conta de quem é da comunidade dele e pode gerir (editar, suspender, remover...)
  const [managed, setManaged] = useState<ManagedMember | null>(null);
  const loadManaged = () => {
    if (!isLeader || isOwnProfile || !currentUser?.churchId || !id) { setManaged(null); return; }
    api.getChurchMembers(currentUser.churchId)
      .then(res => {
        const list: ManagedMember[] = Array.isArray(res.data) ? res.data : res.data?.users || [];
        setManaged(list.find(m => m.id === id) || null);
      })
      .catch(() => setManaged(null));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(loadManaged, [id, isLeader, isOwnProfile, currentUser?.churchId]);
  const admin = useMemberAdmin({
    churchId: currentUser?.churchId || '',
    canChangeRole: !!community?.isOwner || currentUser?.role === 'admin',
    onChanged: () => {
      loadManaged();
      if (id) api.getUserProfile(id).then(res => { if (res.success) setProfile(res.data); }).catch(() => {});
    },
  });

  const fillForm = (data: UserProfile) => setEditForm({
    name: data.name,
    age: data.age ? String(data.age) : '',
    bio: data.bio || '',
    location: data.location || '',
    title: data.title || '',
    backgroundTheme: data.backgroundTheme || 'light',
    skillsText: (data.skills || []).join(', '),
    profileImage: data.profileImage || '',
    socialLinks: (data.socialLinks || []).map(l => ({ platform: l.platform, url: l.url })),
  });

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setIsEditing(false);
    setReported(false);
    api.getUserProfile(id)
      .then(result => {
        if (result.success) {
          setProfile(result.data);
          fillForm(result.data);
        }
      })
      .catch(() => setProfile(null))
      .finally(() => setLoading(false));
  }, [id]);

  // Abre (ou cria) a conversa privada com esta pessoa
  const handleMessage = async () => {
    if (!profile) return;
    setOpeningChat(true);
    try {
      const res = await api.startConversation(profile.id);
      navigate(`/messages?c=${res.data.id}`);
    } catch (err: any) {
      notify(err.message || tr('Não foi possível abrir a conversa'));
      setOpeningChat(false);
    }
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProfileImagePreview(URL.createObjectURL(file));
    setUploadingImage(true);
    try {
      const result = await api.uploadProfileImage(file);
      if (result.success) {
        setEditForm(prev => ({ ...prev, profileImage: result.data.profileImage }));
        notify(tr('Foto carregada. Toque em "Salvar" para confirmar.'), 'success');
      }
    } catch (err: any) {
      notify(err.message || tr('Não foi possível enviar a foto'));
      setProfileImagePreview('');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const result = await api.updateUserProfile({
        name: editForm.name,
        age: editForm.age ? parseInt(editForm.age, 10) : null,
        bio: editForm.bio,
        location: editForm.location,
        title: editForm.title,
        backgroundTheme: editForm.backgroundTheme,
        skills: editForm.skillsText.split(',').map(s => s.trim()).filter(Boolean),
        socialLinks: editForm.socialLinks.filter(l => l.url.trim()).map(l => ({ platform: l.platform, url: l.url.trim() })),
        profileImage: editForm.profileImage || undefined,
      });
      if (result.success) {
        setProfile(result.data);
        setIsEditing(false);
        setProfileImagePreview('');
        updateUser({ name: result.data.name, profileImage: result.data.profileImage, title: result.data.title });
        notify(tr('Perfil atualizado'), 'success');
      }
    } catch (err: any) {
      // O formulário fica aberto com o que foi escrito
      notify(err.message || tr('Não foi possível guardar o perfil'));
    } finally {
      setSaving(false);
    }
  };

  const cancelEdit = () => {
    if (profile) fillForm(profile);
    setProfileImagePreview('');
    setIsEditing(false);
  };

  const handleToggleBlock = async () => {
    if (!profile) return;
    if (!profile.isBlocked && !confirm(tr('Bloquear {0}? As publicações, comentários e mensagens desta pessoa deixam de aparecer para você.', profile.name))) return;
    setBlocking(true);
    try {
      if (profile.isBlocked) await api.unblockUser(profile.id);
      else await api.blockUser(profile.id);
      setProfile({ ...profile, isBlocked: !profile.isBlocked });
      notify(profile.isBlocked ? tr('Pessoa desbloqueada') : tr('Pessoa bloqueada'), 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível atualizar o bloqueio'));
    } finally {
      setBlocking(false);
    }
  };

  const setSocialLink = (i: number, field: 'platform' | 'url', value: string) =>
    setEditForm(prev => ({ ...prev, socialLinks: prev.socialLinks.map((l, idx) => idx === i ? { ...l, [field]: value } : l) }));

  if (loading) {
    return <div className="loading-block" role="status" aria-label={tr('Carregando o perfil')}><span uk-spinner="ratio: 1.2"></span></div>;
  }

  if (!profile) {
    return (
      <div className="page is-medium">
        <div className="card"><EmptyState icon="user" title={tr('Perfil não encontrado')} text={tr('Só é possível ver perfis de pessoas da sua comunidade.')} /></div>
      </div>
    );
  }

  const avatarSrc = profileImagePreview || editForm.profileImage || profile.profileImage;
  const guardianViewer = currentUser?.role === 'guardian';
  const menuActions: MenuAction[] = isOwnProfile ? [] : [
    ...(!guardianViewer ? [{ label: reported ? tr('Denúncia enviada') : tr('Denunciar perfil'), icon: 'flag' as const, disabled: reported, onSelect: async () => setReported(await sendReport('profile', profile.id)) }] : []),
    { label: profile.isBlocked ? tr('Desbloquear') : tr('Bloquear'), icon: profile.isBlocked ? 'unlock' : 'ban', danger: !profile.isBlocked, disabled: blocking, onSelect: handleToggleBlock },
  ];

  return (
    <div className="page is-medium">
      <section className="profile-head" aria-labelledby="profile-name">
        <div className="profile-head-row">
          <Avatar name={profile.name} profileImage={profile.profileImage} size={96} />
          <div className="profile-info">
            <h1 id="profile-name" className="profile-name">{profile.name}</h1>
            {titlesOf(profile).length > 0 && (
              <p className="cargo-title-badges">
                {titlesOf(profile).map(t => <span key={t} className="cargo-title-badge"><Icon name="badge" size={14} /> {cargoTitleLabel(t)}</span>)}
              </p>
            )}
            {isOwnProfile && !!currentUser?.churchId && currentUser.role !== 'guardian' && <AskAnotherCargo titles={titlesOf(profile)} />}
            {profile.title && <p className="profile-title">{profile.title}</p>}
            <div className="profile-facts">
              <span><Icon name={profile.role === 'leader' || profile.role === 'admin' ? 'shield' : 'user'} size={16} /> {roleLabel(profile.role)}</span>
              {managed?.status && managed.status !== 'active' && <span className="tag">{statusLabel(managed)}</span>}
              {profile.churchName && <span><Icon name="users" size={16} /> {profile.churchName}</span>}
              {profile.location && <span><Icon name="location" size={16} /> {profile.location}</span>}
              <span><Icon name="calendar" size={16} /> {tr('Desde {0}', new Date(profile.createdAt).toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' }))}</span>
            </div>
            <div className="profile-actions">
              {isOwnProfile ? (
                !isEditing && (
                  <button type="button" className="uk-button uk-button-default" onClick={() => setIsEditing(true)}>
                    <Icon name="pencil" size={18} /> {tr('Editar perfil')}
                  </button>
                )
              ) : (
                <>
                  {!profile.isBlocked && !guardianViewer && (
                    <button type="button" className="uk-button uk-button-primary" onClick={handleMessage} disabled={openingChat}>
                      <Icon name="messages" size={18} /> {tr('Mensagem')}
                    </button>
                  )}
                  {managed && <MoreMenu actions={admin.actionsFor(managed)} buttonLabel={tr('Gerir')} label={tr('Gerir {0}', profile.name)} />}
                  <MoreMenu actions={menuActions} label={tr('Mais opções sobre {0}', profile.name)} />
                </>
              )}
            </div>
          </div>
        </div>

        {profile.isBlocked && (
          <p className="protected-note" style={{ marginTop: '16px', borderRadius: 'var(--radius)' }}>
            <Icon name="ban" size={16} /> {tr('Você bloqueou esta pessoa: as publicações, comentários e mensagens dela ficam ocultos para você.')}
          </p>
        )}

        {profile.bio && !isEditing && <p className="profile-bio">{profile.bio}</p>}

        {!isEditing && <FlameProfile userId={profile.id} />}

        {!isEditing && <TreeProfile userId={profile.id} />}

        {!isEditing && <BibleMedals userId={profile.id} />}

        {!isEditing && ((profile.skills && profile.skills.length > 0) || profile.socialLinks?.length > 0) && (
          <div style={{ display: 'grid', gap: '16px', marginTop: '20px' }}>
            {profile.skills && profile.skills.length > 0 && (
              <div>
                <h2 className="list-label" style={{ fontSize: '14px', marginBottom: '8px' }}>{tr('Habilidades')}</h2>
                <div className="chip-list">{profile.skills.map(skill => <span key={skill} className="tag">{skill}</span>)}</div>
              </div>
            )}
            {profile.socialLinks?.length > 0 && (
              <div>
                <h2 className="list-label" style={{ fontSize: '14px', marginBottom: '8px' }}>{tr('Redes sociais')}</h2>
                <div className="chip-list">
                  {profile.socialLinks.map(link => (
                    <a key={link.id} href={link.url} target="_blank" rel="noopener noreferrer" className="social-link">
                      {SOCIAL_PLATFORMS[link.platform] || link.platform} <Icon name="external" size={14} />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Editar o próprio perfil */}
      {isOwnProfile && isEditing && (
        <form className="card section" style={{ padding: '20px' }} onSubmit={handleSaveProfile} aria-labelledby="edit-title">
          <h2 id="edit-title" className="list-label" style={{ fontSize: '17px', marginBottom: '16px' }}>{tr('Editar perfil')}</h2>

          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '20px' }}>
            <button type="button" className="avatar-picker" onClick={() => photoInput.current?.click()} aria-label={tr('Escolher foto de perfil')}>
              {avatarSrc ? <img src={avatarSrc} alt="" /> : <Icon name="camera" size={24} />}
            </button>
            <div>
              <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/gif,image/webp" hidden onChange={handleImageSelect} />
              <button type="button" className="uk-button uk-button-default uk-button-small" onClick={() => photoInput.current?.click()} disabled={uploadingImage}>
                {uploadingImage ? tr('Enviando…') : tr('Alterar foto')}
              </button>
              <p className="form-hint">{tr('JPEG, PNG, GIF ou WebP.')}</p>
            </div>
          </div>

          <div className="form-grid">
            <div>
              <label className="form-label" htmlFor="profile-name-input">{tr('Nome')}</label>
              <input id="profile-name-input" className="form-input" type="text" value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })} required />
            </div>
            <div>
              <label className="form-label" htmlFor="profile-age">{tr('Idade')}</label>
              <input id="profile-age" className="form-input" type="number" min="1" max="150" value={editForm.age} onChange={e => setEditForm({ ...editForm, age: e.target.value })} />
            </div>
            <div>
              <label className="form-label" htmlFor="profile-location">{tr('Localização')}</label>
              <input id="profile-location" className="form-input" type="text" placeholder={tr('Ex.: Matola, Maputo')} value={editForm.location} onChange={e => setEditForm({ ...editForm, location: e.target.value })} />
            </div>
            <div>
              <label className="form-label" htmlFor="profile-title">{tr('Título ou função')}</label>
              <input id="profile-title" className="form-input" type="text" placeholder={tr('Ex.: Líder de louvor')} value={editForm.title} onChange={e => setEditForm({ ...editForm, title: e.target.value })} />
            </div>
            <div className="is-wide">
              <label className="form-label" htmlFor="profile-bio">{tr('Sobre você')}</label>
              <textarea id="profile-bio" className="form-input" rows={3} placeholder={tr('Conte um pouco sobre você…')} value={editForm.bio} onChange={e => setEditForm({ ...editForm, bio: e.target.value })} />
            </div>
            <div className="is-wide">
              <label className="form-label" htmlFor="profile-skills">{tr('Habilidades')}</label>
              <input id="profile-skills" className="form-input" type="text" placeholder={tr('Ex.: Música, Design, Liderança')} value={editForm.skillsText} onChange={e => setEditForm({ ...editForm, skillsText: e.target.value })} aria-describedby="profile-skills-hint" />
              <p id="profile-skills-hint" className="form-hint">{tr('Separe por vírgulas.')}</p>
            </div>
            <fieldset className="is-wide" style={{ margin: 0, padding: 0, border: 0, display: 'grid', gap: '8px' }}>
              <legend className="form-label">{tr('Redes sociais')}</legend>
              {editForm.socialLinks.map((link, i) => (
                <div key={i} style={{ display: 'flex', gap: '8px' }}>
                  <select className="uk-select" aria-label={tr('Rede {0}', i + 1)} value={link.platform} onChange={e => setSocialLink(i, 'platform', e.target.value)} style={{ width: '150px', flexShrink: 0 }}>
                    {Object.entries(SOCIAL_PLATFORMS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  <input className="form-input" type="url" placeholder={tr('https://…')} aria-label={tr('Endereço da rede {0}', i + 1)} value={link.url} onChange={e => setSocialLink(i, 'url', e.target.value)} />
                  <button type="button" className="action-btn" aria-label={tr('Remover a rede {0}', i + 1)} onClick={() => setEditForm(prev => ({ ...prev, socialLinks: prev.socialLinks.filter((_, idx) => idx !== i) }))}>
                    <Icon name="close" size={18} />
                  </button>
                </div>
              ))}
              {editForm.socialLinks.length < 4 && (
                <button type="button" className="ghost-btn" style={{ justifySelf: 'start', paddingLeft: 0 }}
                  onClick={() => setEditForm(prev => ({ ...prev, socialLinks: [...prev.socialLinks, { platform: Object.keys(SOCIAL_PLATFORMS).find(p => !prev.socialLinks.some(l => l.platform === p)) || 'instagram', url: '' }] }))}>
                  <Icon name="plus" size={18} /> {tr('Adicionar rede social')}
                </button>
              )}
            </fieldset>
          </div>

          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={cancelEdit}>{tr('Cancelar')}</button>
            <button type="submit" className="form-btn primary" disabled={saving || uploadingImage}>
              {saving ? <><span uk-spinner="ratio: 0.5"></span> {tr('Salvando…')}</> : tr('Salvar')}
            </button>
          </div>
        </form>
      )}

      {/* Marcações: fotos e vídeos em que a pessoa foi marcada */}
      {!isEditing && <ProfileTags userId={profile.id} own={isOwnProfile} />}

      {/* Distintivos */}
      {profile.achievements?.length > 0 && (
        <section className="section" aria-labelledby="achievements-title">
          <h2 id="achievements-title" className="list-label">{tr('Distintivos')}</h2>
          <div className="card">
            {profile.achievements.map((a: any) => (
              <div key={a.id} className="list-row">
                <Icon name="award" size={22} className="muted" />
                <span className="list-row-body">
                  <span className="list-row-title"><span>{a.name}</span></span>
                  {a.description && <span className="list-row-meta" style={{ display: 'block', whiteSpace: 'normal' }}>{a.description}</span>}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {admin.modals}
    </div>
  );
};

export default Profile;
