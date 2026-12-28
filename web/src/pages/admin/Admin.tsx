import React, { useCallback, useEffect, useState } from 'react';
import UIkit from 'uikit';
import { Link, Navigate, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { LanguageSwitch } from '../../components/Language';
import Icon, { IconName } from '../../components/Icon';
import Avatar from '../../components/Avatar';
import PageHeader from '../../components/PageHeader';
import VerificationsPanel from '../../components/VerificationsPanel';
import PasswordLinkModal from '../../components/PasswordLink';
import Modal from '../../components/Modal';
import MoreMenu, { MenuAction } from '../../components/MoreMenu';
import { plural, roleLabel } from '../../lib/format';
import { useCountUp } from '../../lib/motion';
import { tr, trx, LOCALE } from '../../lib/i18n';

interface Person {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  profileImage?: string | null;
  createdAt: string;
  leaderVerifiedAt?: string | null;
  church?: { name: string } | null;
}

interface Overview {
  counts: Record<'people' | 'peopleWeek' | 'leaders' | 'verifiedLeaders' | 'members' | 'churches' | 'posts' | 'postsWeek' | 'prayers' | 'events' | 'pendingVerifications' | 'openReports', number>;
  pending: { id: string; churchName: string; position: string; city: string; country: string; submittedAt: string; user: { name: string; email: string } }[];
  recent: Person[];
}

interface Community {
  id: string;
  name: string;
  createdAt: string;
  members: number;
  posts: number;
  leader: { name: string; email: string } | null;
}

const LINKS: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/admin', label: tr('Visão geral'), icon: 'dashboard', end: true },
  { to: '/admin/lideres', label: tr('Líderes'), icon: 'shield' },
  { to: '/admin/comunidades', label: tr('Comunidades'), icon: 'world' },
  { to: '/admin/pessoas', label: tr('Pessoas'), icon: 'users' },
  { to: '/admin/radio', label: tr('Rádio'), icon: 'radio' },
];

const STATUS: Record<string, string> = { active: tr('Ativa'), suspended: tr('Suspensa'), blocked: tr('Bloqueada') };

// Só a data (sem as horas): "22 de novembro de 2026"
const day = (value: string | Date) => new Date(value).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' });

const CountUp = ({ value }: { value: number }) => <>{useCountUp(value)}</>;

const Stat = ({ label, value, sub }: { label: string; value: number; sub?: string }) => (
  <div className="stat">
    <div className="stat-label">{label}</div>
    <div className="stat-value"><CountUp value={value} /></div>
    {sub && <div className="stat-sub">{sub}</div>}
  </div>
);

const Loading = () => <div className="loading-block" role="status" aria-label={tr('Carregando')}><span uk-spinner="ratio: 1"></span></div>;

// Papel com o selo de verificação dos líderes
const RoleTag = ({ person }: { person: Person }) => (
  <span className="tag">
    {roleLabel(person.role)}
    {person.role === 'leader' && (person.leaderVerifiedAt ? tr(' · verificado') : tr(' · por verificar'))}
  </span>
);

const PersonCell = ({ person }: { person: Person }) => (
  <span className="admin-person">
    <Avatar name={person.name} profileImage={person.profileImage} size={32} />
    <span className="admin-person-text">
      <span className="admin-person-name truncate">{person.name}</span>
      <span className="admin-person-email truncate">{person.email}</span>
    </span>
  </span>
);

const PeopleTable = ({ people, actionsFor }: { people: Person[]; actionsFor?: (p: Person) => MenuAction[] }) => (
  <div className={`card table-scroll${actionsFor ? ' has-menu' : ''}`}>
    <table className="data-table">
      <thead>
        <tr>
          <th scope="col">{tr('Pessoa')}</th>
          <th scope="col">{tr('Papel')}</th>
          <th scope="col">{tr('Comunidade')}</th>
          <th scope="col">{tr('Conta')}</th>
          <th scope="col">{tr('Desde')}</th>
          {actionsFor && <th scope="col"><span className="visually-hidden">{tr('Ações')}</span></th>}
        </tr>
      </thead>
      <tbody>
        {people.map((p) => {
          const actions = actionsFor?.(p) || [];
          return (
            <tr key={p.id}>
              <td><PersonCell person={p} /></td>
              <td><RoleTag person={p} /></td>
              <td className={p.church ? undefined : 'muted'}>{p.church?.name || tr('Sem comunidade')}</td>
              <td className={p.status === 'active' ? undefined : 'text-danger'}>{STATUS[p.status] || p.status}</td>
              <td className="muted">{day(p.createdAt)}</td>
              {actionsFor && <td>{actions.length > 0 && <MoreMenu actions={actions} buttonLabel={tr('Gerir')} label={tr('Gerir {0}', p.name)} />}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

type DialogKind = 'message' | 'suspend' | 'block' | 'revoke' | 'member' | 'delete';
const SUSPENSION_DAYS = [1, 3, 7, 15, 30, 90];
const DIALOG: Record<DialogKind, { title: string; field: string; submit: string; danger?: boolean; hint: string; placeholder: string }> = {
  message: {
    title: tr('Enviar mensagem'), field: tr('Mensagem'), submit: tr('Enviar'),
    hint: tr('Chega às notificações da pessoa, com o texto inteiro.'),
    placeholder: tr('Ex.: Retire a publicação de ontem: não respeita as regras da comunidade.'),
  },
  suspend: {
    title: tr('Suspender conta'), field: tr('Motivo'), submit: tr('Suspender'), danger: true,
    hint: tr('A pessoa não entra até ao fim da suspensão e vê este motivo quando tenta.'),
    placeholder: tr('Ex.: Publicações impróprias.'),
  },
  block: {
    title: tr('Bloquear conta'), field: tr('Motivo'), submit: tr('Bloquear'), danger: true,
    hint: tr('A conta fica bloqueada até ser reativada. A pessoa vê este motivo quando tenta entrar.'),
    placeholder: tr('Ex.: Comportamento inapropriado repetido.'),
  },
  member: {
    title: tr('Passar para jovem da comunidade'), field: tr('Comunidade'), submit: tr('Passar para jovem'),
    hint: tr('Para quem criou conta de líder por engano. A pessoa vira jovem da comunidade escolhida e entra com o mesmo e-mail e a mesma senha. Menores de 18 anos não: a liderança cadastra com os responsáveis.'),
    placeholder: '',
  },
  // A palavra EXCLUIR é a mesma nos dois idiomas: o servidor confere-a
  delete: {
    title: tr('Excluir conta'), field: tr('Para confirmar, digite EXCLUIR'), submit: tr('Excluir conta'), danger: true,
    hint: tr('Apaga a conta e tudo o que é dela: publicações, comentários, mensagens e pontos. Não tem volta. Se a pessoa estiver numa igreja, os pontos dela saem do placar.'),
    placeholder: 'EXCLUIR',
  },
  revoke: {
    title: tr('Retirar verificação de líder'), field: tr('Motivo'), submit: tr('Retirar verificação'), danger: true,
    hint: tr('O líder deixa de estar verificado e recebe este motivo. Pode enviar um pedido novo.'),
    placeholder: tr('Ex.: Os documentos não correspondem à igreja indicada.'),
  },
};

/** Poderes do administrador sobre uma conta: mensagem, suspensão, bloqueio, reativação e verificação de líder. */
const usePersonActions = (onChanged: () => void) => {
  const [dialog, setDialog] = useState<{ kind: DialogKind; person: Person } | null>(null);
  const [text, setText] = useState('');
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [churches, setChurches] = useState<{ id: string; name: string }[] | null>(null);
  const [churchId, setChurchId] = useState('');
  const [pwFor, setPwFor] = useState<Person | null>(null);

  const open = (kind: DialogKind, person: Person) => {
    setDialog({ kind, person }); setText(''); setDays(7); setChurchId('');
    if (kind === 'member' && churches === null) {
      api.getAdminChurches().then((res) => setChurches((res.data || []).map((c: any) => ({ id: c.id, name: c.name })))).catch(() => setChurches([]));
    }
  };
  const done = (message: string) => {
    UIkit.notification({ message, status: 'success', pos: 'top-right' });
    setDialog(null);
    onChanged();
  };
  const fail = (err: any) => UIkit.notification({ message: err.message || tr('Não foi possível concluir'), status: 'danger', pos: 'top-right' });

  const reactivate = async (p: Person) => {
    try {
      await api.moderateAsAdmin(p.id, { action: 'reactivate' });
      done(tr('A conta de {0} foi reativada', p.name));
    } catch (err) { fail(err); }
  };

  const actionsFor = (p: Person): MenuAction[] => p.role === 'admin' ? [] : [
    { label: tr('Enviar mensagem'), icon: 'send', onSelect: () => open('message', p) },
    ...(p.status === 'active'
      ? [
          { label: tr('Suspender'), icon: 'clock' as const, onSelect: () => open('suspend', p) },
          { label: tr('Bloquear'), icon: 'ban' as const, danger: true, onSelect: () => open('block', p) },
        ]
      : [{ label: tr('Reativar conta'), icon: 'unlock' as const, onSelect: () => reactivate(p) }]),
    ...(p.role === 'leader' && p.leaderVerifiedAt
      ? [{ label: tr('Retirar verificação de líder'), icon: 'shield' as const, danger: true, onSelect: () => open('revoke', p) }]
      : []),
    // Conta de líder criada por engano (sem comunidade): vira jovem de uma comunidade
    ...((p.role === 'leader' || p.role === 'member') && !p.church
      ? [{ label: tr('Passar para jovem da comunidade'), icon: 'users' as const, onSelect: () => open('member', p) }]
      : []),
    ...(p.role === 'member' || p.role === 'leader'
      ? [{ label: tr('Gerar link de nova senha'), icon: 'lock' as const, onSelect: () => setPwFor(p) }]
      : []),
    { label: tr('Excluir conta'), icon: 'trash' as const, danger: true, onSelect: () => open('delete', p) },
  ];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dialog) return;
    const { kind, person } = dialog;
    if (kind === 'member' ? !churchId : kind === 'delete' ? text.trim().toUpperCase() !== 'EXCLUIR' : !text.trim()) return;
    setBusy(true);
    try {
      if (kind === 'member') {
        await api.moderateAsAdmin(person.id, { action: 'make_member', churchId });
        done(tr('{0} agora é jovem da {1}', person.name, churches?.find((c) => c.id === churchId)?.name || tr('comunidade##da')));
      } else if (kind === 'delete') {
        await api.deleteUserAsAdmin(person.id);
        done(tr('A conta de {0} foi excluída', person.name));
      } else if (kind === 'message') {
        await api.sendAdminMessage(person.id, text);
        done(tr('Mensagem enviada a {0}', person.name));
      } else if (kind === 'suspend') {
        await api.moderateAsAdmin(person.id, { action: 'suspend', days, reason: text });
        done(tr('{0} foi suspenso por {1}', person.name, plural(days, tr('dia'), tr('dias'))));
      } else if (kind === 'block') {
        await api.moderateAsAdmin(person.id, { action: 'block', reason: text });
        done(tr('A conta de {0} foi bloqueada', person.name));
      } else {
        await api.moderateAsAdmin(person.id, { action: 'revoke_verification', reason: text });
        done(tr('A verificação de {0} foi retirada', person.name));
      }
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const config = dialog && DIALOG[dialog.kind];
  const modal = dialog && config && (
    <Modal
      title={`${config.title} · ${dialog.person.name}`}
      onClose={() => setDialog(null)}
      onSubmit={submit}
      footer={<>
        <button type="button" className="uk-button uk-button-default" onClick={() => setDialog(null)}>{tr('Cancelar')}</button>
        <button type="submit" className={`uk-button ${config.danger ? 'uk-button-danger' : 'uk-button-primary'}`} disabled={busy || (dialog.kind === 'member' ? !churchId : dialog.kind === 'delete' ? text.trim().toUpperCase() !== 'EXCLUIR' : !text.trim())}>
          {busy ? <span uk-spinner="ratio: 0.5"></span> : config.submit}
        </button>
      </>}
    >
      {dialog.kind === 'suspend' && (
        <div className="admin-field">
          <label className="form-label" htmlFor="admin-days">{tr('Duração')}</label>
          <select id="admin-days" className="uk-select" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {SUSPENSION_DAYS.map((d) => <option key={d} value={d}>{plural(d, tr('dia'), tr('dias'))}</option>)}
          </select>
        </div>
      )}
      {dialog.kind === 'member' ? (
        <div className="admin-field">
          <p style={{ marginTop: 0 }}>{dialog.person.email}</p>
          <label className="form-label" htmlFor="admin-church">{config.field}</label>
          {churches === null ? <span uk-spinner="ratio: 0.6"></span> : (
            <select id="admin-church" className="uk-select" value={churchId} onChange={(e) => setChurchId(e.target.value)} data-autofocus required>
              <option value="">{tr('Escolha a comunidade')}</option>
              {churches.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          <p className="form-hint">{config.hint}</p>
        </div>
      ) : dialog.kind === 'delete' ? (
        <div className="admin-field">
          <p style={{ marginTop: 0 }}>
            <strong>{dialog.person.name}</strong><br />
            <span className="muted">{dialog.person.email} · {dialog.person.church?.name || tr('Sem comunidade')}</span>
          </p>
          <p className="form-error" style={{ marginTop: 0 }}>{config.hint}</p>
          <label className="form-label" htmlFor="admin-confirm">{config.field}</label>
          <input id="admin-confirm" className="uk-input" value={text} placeholder={config.placeholder} autoComplete="off"
            onChange={(e) => setText(e.target.value)} data-autofocus required />
        </div>
      ) : (
        <div className="admin-field">
          <label className="form-label" htmlFor="admin-text">{config.field}</label>
          <textarea id="admin-text" className="uk-textarea" rows={4} maxLength={500} value={text} placeholder={config.placeholder}
            onChange={(e) => setText(e.target.value)} data-autofocus required />
          <p className="form-hint">{config.hint} <span className="muted">{text.length}/500</span></p>
        </div>
      )}
    </Modal>
  );

  const modals = <>{modal}{pwFor && <PasswordLinkModal userId={pwFor.id} name={pwFor.name} onClose={() => setPwFor(null)} />}</>;
  return { actionsFor, modal: modals };
};

/** Consola do administrador: cabeçalho próprio e navegação à esquerda, fora da app dos membros. */
export const AdminLayout = ({ bell }: { bell?: React.ReactNode }) => {
  const { user, isAuthenticated, isLoading, logout } = useAuth();
  const navigate = useNavigate();

  // Espera pela sessão guardada, como a PrivateRoute (senão um link direto volta à visão geral)
  if (isLoading) return <Loading />;
  if (!isAuthenticated) return <Navigate to="/admin/entrar" replace />;
  if (user?.role !== 'admin') return <Navigate to="/" replace />;

  const leave = () => {
    logout();
    navigate('/admin/entrar', { replace: true });
  };

  return (
    <div className="app is-wide">
      <header className="app-header">
        <div className="app-header-inner">
          <Link to="/admin" className="brand" aria-label={tr('Fourux, administração')}><img className="brand-mark" src="/icons/logo-tile.webp" alt="" width={32} height={32} /><span className="brand-name">fourux</span></Link>
          <span className="admin-badge">{tr('Administração')}</span>
          <div className="admin-header-actions">
            {bell}
            <Link to="/" className="uk-button uk-button-default uk-button-small">{tr('Ver a app')}</Link>
            <button type="button" className="uk-button uk-button-default uk-button-small" onClick={leave}>{tr('Sair')}</button>
          </div>
        </div>
      </header>
      <main id="conteudo" className="app-main" tabIndex={-1}>
        <div className="panel">
          <nav className="panel-nav" aria-label={tr('Administração')}>
            <div className="panel-nav-group">
              <p className="panel-nav-title">{tr('Plataforma')}</p>
              {LINKS.map((link) => (
                <NavLink key={link.to} to={link.to} end={link.end} className={({ isActive }) => `panel-nav-link${isActive ? ' is-active' : ''}`}>
                  <Icon name={link.icon} size={18} /> {link.label}
                </NavLink>
              ))}
            </div>
          </nav>
          <div className="panel-main"><Outlet /><LanguageSwitch /></div>
        </div>
      </main>
    </div>
  );
};

export const AdminOverview = () => {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    api.getAdminOverview().then((res) => setData(res.data)).catch((err) => setError(err.message || tr('Não foi possível carregar')));
  }, []);
  const { actionsFor, modal } = usePersonActions(load);

  useEffect(load, [load]);

  if (error) return <p className="list-empty">{error}</p>;
  if (!data) return <Loading />;
  const c = data.counts;

  return (
    <div>
      <PageHeader title={tr('Visão geral')} subtitle={tr('A Fourux hoje, {0}.', day(new Date()))} />

      {c.pendingVerifications > 0 && (
        <div className="card admin-alert" role="status">
          <p>
            <strong>{plural(c.pendingVerifications, tr('líder espera'), tr('líderes esperam'))}</strong> {tr('a sua aprovação para abrir a comunidade.')}
          </p>
          <Link to="/admin/lideres" className="uk-button uk-button-primary">{tr('Analisar pedidos')}</Link>
        </div>
      )}

      <section className="card" aria-label={tr('Números da plataforma')}>
        <div className="stat-grid">
          <Stat label={tr('Pessoas')} value={c.people} sub={tr('+{0} nesta semana', c.peopleWeek)} />
          <Stat label={tr('Líderes')} value={c.leaders} sub={plural(c.verifiedLeaders, tr('verificado'), tr('verificados'))} />
          <Stat label={tr('Comunidades')} value={c.churches} sub={plural(c.members, tr('membro'), tr('membros'))} />
          <Stat label={tr('Publicações')} value={c.posts} sub={tr('+{0} nesta semana', c.postsWeek)} />
          <Stat label={tr('Pedidos de oração')} value={c.prayers} sub={plural(c.events, tr('encontro marcado'), tr('encontros marcados'))} />
          <Stat label={tr('Denúncias abertas')} value={c.openReports} />
        </div>
      </section>

      <section className="section" aria-labelledby="admin-pending">
        <div className="section-head">
          <h2 id="admin-pending" className="list-label">{tr('Líderes à espera de aprovação')}</h2>
          <Link to="/admin/lideres" className="section-link">{tr('Ver todos')}</Link>
        </div>
        <div className="card">
          {data.pending.length === 0 ? (
            <p className="list-empty">{tr('Nenhum pedido à espera.')}</p>
          ) : (
            <ul className="admin-list">
              {data.pending.map((v) => (
                <li key={v.id}>
                  <span className="admin-person-text">
                    <span className="admin-person-name">{v.user.name} · {v.churchName}</span>
                    <span className="admin-person-email">{trx('{0} · {1}, {2} · enviado em {3}', v.position, v.city, v.country, day(v.submittedAt))}</span>
                  </span>
                  <Link to="/admin/lideres" className="uk-button uk-button-default uk-button-small">{tr('Analisar')}</Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="section" aria-labelledby="admin-recent">
        <div className="section-head">
          <h2 id="admin-recent" className="list-label">{tr('Cadastros recentes')}</h2>
          <Link to="/admin/pessoas" className="section-link">{tr('Ver todas as pessoas')}</Link>
        </div>
        {data.recent.length ? <PeopleTable people={data.recent} actionsFor={actionsFor} /> : <div className="card"><p className="list-empty">{tr('Ainda não há cadastros.')}</p></div>}
      </section>
      {modal}
    </div>
  );
};

export const AdminLeaders = () => (
  <div>
    <PageHeader title={tr('Líderes')} subtitle={tr('Confira os dados da igreja e os documentos antes de aprovar. Só líderes aprovados abrem comunidade.')} />
    <VerificationsPanel />
  </div>
);

export const AdminChurches = () => {
  const [list, setList] = useState<Community[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getAdminChurches().then((res) => setList(res.data)).catch((err) => setError(err.message || tr('Não foi possível carregar')));
  }, []);

  if (error) return <p className="list-empty">{error}</p>;
  if (!list) return <Loading />;

  return (
    <div>
      <PageHeader title={tr('Comunidades')} subtitle={tr('{0} na Fourux.', plural(list.length, tr('comunidade'), tr('comunidades')))} />
      {list.length === 0 ? (
        <div className="card"><p className="list-empty">{tr('Ainda não há comunidades. Aparecem aqui quando um líder aprovado cria a sua.')}</p></div>
      ) : (
        <div className="card table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{tr('Comunidade')}</th>
                <th scope="col">{tr('Líder')}</th>
                <th scope="col">{tr('Membros')}</th>
                <th scope="col">{tr('Publicações')}</th>
                <th scope="col">{tr('Criada em')}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <td style={{ fontWeight: 600 }}>{c.name}</td>
                  <td>
                    {c.leader ? (
                      <span className="admin-person-text">
                        <span className="admin-person-name">{c.leader.name}</span>
                        <span className="admin-person-email">{c.leader.email}</span>
                      </span>
                    ) : <span className="muted">{tr('Sem líder')}</span>}
                  </td>
                  <td>{c.members}</td>
                  <td>{c.posts}</td>
                  <td className="muted">{day(c.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const AdminPeople = () => {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ users: Person[]; total: number; pageSize: number } | null>(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const { actionsFor, modal } = usePersonActions(() => setVersion((v) => v + 1));

  // Busca enquanto escreve, com uma pequena pausa
  useEffect(() => {
    const timer = window.setTimeout(() => {
      api.getAdminUsers(query.trim(), page)
        .then((res) => { setResult(res.data); setError(''); })
        .catch((err) => setError(err.message || tr('Não foi possível carregar')));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, page, version]);

  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;

  return (
    <div>
      <PageHeader title={tr('Pessoas')} subtitle={!result ? tr('Todas as contas da plataforma.') : query.trim() ? `${plural(result.total, tr('pessoa encontrada'), tr('pessoas encontradas'))}.` : tr('{0} na Fourux.', plural(result.total, tr('pessoa'), tr('pessoas')))} />
      <div className="admin-search">
        <label className="visually-hidden" htmlFor="admin-search">{tr('Buscar por nome ou e-mail')}</label>
        <input id="admin-search" className="uk-input" type="search" placeholder={tr('Buscar por nome ou e-mail')}
          value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
      </div>
      {error ? <p className="list-empty">{error}</p>
        : !result ? <Loading />
        : result.users.length === 0 ? <div className="card"><p className="list-empty">{tr('Ninguém encontrado.')}</p></div>
        : <PeopleTable people={result.users} actionsFor={actionsFor} />}
      {result && pages > 1 && (
        <div className="admin-pager">
          <button type="button" className="uk-button uk-button-default uk-button-small" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>{tr('Anterior')}</button>
          <span className="muted">{trx('Página {0} de {1}', page, pages)}</span>
          <button type="button" className="uk-button uk-button-default uk-button-small" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>{tr('Próxima')}</button>
        </div>
      )}
      {modal}
    </div>
  );
};
