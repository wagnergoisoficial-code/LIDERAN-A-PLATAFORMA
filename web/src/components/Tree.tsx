import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import UIkit from 'uikit';
import { api } from '../services/api';
import Avatar from './Avatar';
import Icon from './Icon';
import Modal from './Modal';
import { tr, trx, lang } from '../lib/i18n';

/* ─── Tipos (o que o servidor devolve) ──────────────────────── */
export interface TreePerson { id: string; name: string; gender?: string | null; profileImage?: string | null }
interface Twig { id: string; gone: boolean; golden: boolean; person?: TreePerson }
export interface TreeFruit extends Twig { children: Twig[]; more: number }
export interface TreeRoot { type: 'pessoa' | 'pendente' | 'sozinho' | 'familia' | 'outra'; person?: TreePerson; label?: string }
export interface TreeProfileData {
  person: TreePerson; own: boolean; asks: boolean; root: TreeRoot | null;
  fruits: TreeFruit[]; total: number; golden: number; reach: number;
  level: { key: string; name: string; next: { name: string; missing: number } | null };
  seals: string[]; invite: string | null;
}
export interface TreeState {
  origin: string | null; asks: boolean;
  root: { linkId: string; status: 'pending' | 'confirmed'; person: TreePerson | null } | null;
  requests: { id: string; person: TreePerson }[];
  invite: string | null;
}

const firstName = (name?: string) => (name || '').trim().split(/\s+/)[0] || '';
const initials = (name?: string) => {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
};
export const art = (g?: string | null) => (g === 'feminino' ? 'a' : g === 'masculino' ? 'o' : 'o(a)');
// "o João" / "a Ana"; em inglês não há artigo
const withArt = (p: TreePerson) => (lang === 'en' ? firstName(p.name) : `${art(p.gender)} ${firstName(p.name)}`);
const notify = (message: string, status: 'success' | 'danger' | 'warning' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });
// Avisa os outros blocos (feed, perfil, página da árvore) que algo mudou
export const treeChanged = () => window.dispatchEvent(new Event('fourux:tree'));
const useTreeEvent = (load: () => void) => {
  useEffect(() => {
    window.addEventListener('fourux:tree', load);
    return () => window.removeEventListener('fourux:tree', load);
  }, [load]);
};

/* ─── O desenho: raiz embaixo, você no tronco, frutos na copa ── */
const C = { trunk: '#854F0B', dark: '#639922', light: '#97C459', gold: '#EF9F27', goldRing: '#FAC775', red: '#D85A30', gone: '#B3B3B3' };
// Lugar de cada fruto na copa (em relação ao centro da copa, antes da escala)
const SLOTS: [number, number][] = [[-42, -16], [42, -20], [72, 26], [-70, 30], [0, -52], [-12, 24], [30, 20], [-88, 0], [90, -2], [-40, -56], [44, -60], [4, -14]];
const SCALE: Record<string, number> = { jovem: 0.78, frutifera: 0.9, grande: 1, floresta: 1 };
const MAX: Record<string, number> = { broto: 2, jovem: 6, frutifera: 9, grande: 12, floresta: 12 };

const FruitDot: React.FC<{ x: number; y: number; r: number; fruit: Twig; onOpen: (id: string) => void }> = ({ x, y, r, fruit, onOpen }) => {
  const color = fruit.gone ? C.gone : fruit.golden ? C.gold : C.red;
  const label = fruit.gone ? tr('Um fruto') : `${fruit.person?.name}${fruit.golden ? tr(', veio ao culto') : tr(', criou a conta')}`;
  const open = () => { if (!fruit.gone && fruit.person) onOpen(fruit.person.id); };
  return (
    <g className={`tree-fruit${fruit.gone ? '' : ' is-link'}`} role={fruit.gone ? 'img' : 'link'} tabIndex={fruit.gone ? -1 : 0} aria-label={label}
      onClick={open} onKeyDown={e => { if (e.key === 'Enter') open(); }}>
      <circle cx={x} cy={y} r={r} fill={color} stroke={fruit.golden ? C.goldRing : 'none'} strokeWidth={fruit.golden ? 4 : 0} />
      {!fruit.gone && <text x={x} y={y + 4.5} textAnchor="middle" className={fruit.golden ? 'tf-gold' : 'tf-red'} fontSize={r > 12 ? 12.5 : 9}>{initials(fruit.person?.name)}</text>}
    </g>
  );
};

export const TreeDrawing: React.FC<{ data: TreeProfileData }> = ({ data }) => {
  const navigate = useNavigate();
  const open = (id: string) => navigate(`/profile/${id}`);
  const key = data.level.key;
  const s = SCALE[key] || 0;
  const cx = 170;
  const cy = 150 - 50 * s;
  const max = MAX[key] || 0;
  const shown = data.fruits.length > max ? data.fruits.slice(0, max - 1) : data.fruits;
  const hidden = data.fruits.length - shown.length;
  const root = data.root;
  const meLabel = data.own ? tr('Você') : firstName(data.person.name);

  // Posição de cada fruto (no broto, ao lado das folhas)
  const spots: [number, number][] = key === 'broto' ? [[136, 176], [204, 170]] : SLOTS.map(([dx, dy]) => [cx + dx * s, cy + dy * s]);
  const r = key === 'broto' ? 14 : Math.round(12 + 3 * s);
  // Corta o céu vazio: a semente e o broto ficam baixinhos, a árvore cresce para cima
  const top = Math.max(0, Math.floor(s > 0 ? cy - 90 * s - 8 : key === 'broto' ? 140 : 178));

  return (
    <svg className="tree-svg" viewBox={`0 ${top} 340 ${330 - top}`} role="img" aria-label={tr('Árvore de {0}: {1}, {2} {3}', data.person.name, data.level.name, data.total, data.total === 1 ? tr('fruto') : tr('frutos'))}>
      {key === 'floresta' && [[62, 0.42], [282, 0.36]].map(([x, k]) => (
        <g key={x} aria-hidden="true">
          <rect x={x - 5} y={262 - 70 * k} width={10} height={70 * k} fill={C.trunk} rx={3} />
          <circle cx={x} cy={262 - 70 * k - 40 * k} r={52 * k} fill={C.dark} />
          <circle cx={x - 14 * k} cy={262 - 70 * k - 60 * k} r={30 * k} fill={C.light} />
        </g>
      ))}

      {/* Tronco e copa */}
      {s > 0 && (
        <g aria-hidden="true">
          <path d={`M${cx - 16 * s} 262 Q${cx - 8 * s} 205 ${cx - 10 * s} 150 L${cx + 10 * s} 150 Q${cx + 8 * s} 205 ${cx + 16 * s} 262 Z`} fill={C.trunk} />
          <path d={`M${cx} 168 C${cx - 22 * s} 150 ${cx - 44 * s} 140 ${cx - 62 * s} 140`} stroke={C.trunk} strokeWidth={7 * s} fill="none" strokeLinecap="round" />
          <path d={`M${cx + 4} 162 C${cx + 26 * s} 148 ${cx + 46 * s} 138 ${cx + 64 * s} 138`} stroke={C.trunk} strokeWidth={7 * s} fill="none" strokeLinecap="round" />
          {[[0, -12, 64], [-58, 12, 46], [60, 10, 48]].map(([dx, dy, rr], i) => <circle key={`d${i}`} cx={cx + dx * s} cy={cy + dy * s} r={rr * s} fill={C.dark} />)}
          {[[-30, -30, 40], [35, -34, 38], [0, -60, 30]].map(([dx, dy, rr], i) => <circle key={`l${i}`} cx={cx + dx * s} cy={cy + dy * s} r={rr * s} fill={C.light} />)}
        </g>
      )}
      {key === 'broto' && (
        <g aria-hidden="true">
          <path d="M170 262 C168 236 172 214 170 186" stroke="#3B6D11" strokeWidth={5} fill="none" strokeLinecap="round" />
          <ellipse cx={150} cy={190} rx={24} ry={11} fill={C.dark} transform="rotate(-28 150 190)" />
          <ellipse cx={190} cy={184} rx={24} ry={11} fill={C.light} transform="rotate(26 190 184)" />
        </g>
      )}
      {key === 'semente' && (
        <g aria-hidden="true">
          <ellipse cx={170} cy={262} rx={20} ry={11} fill={C.trunk} />
          <path d="M170 252 C168 246 171 241 175 238" stroke="#639922" strokeWidth={3} fill="none" strokeLinecap="round" />
        </g>
      )}

      {/* Frutos (e os frutos dos frutos, pequeninos) */}
      {shown.map((f, i) => {
        const [x, y] = spots[i];
        return (
          <g key={f.id}>
            {f.children.length > 0 && (
              <g aria-hidden="true">
                <path d={`M${x + r * 0.6} ${y + r * 0.6} l9 9`} stroke={C.trunk} strokeWidth={2} />
                {f.children.slice(0, 3).map((c, j) => (
                  <circle key={c.id} cx={x + r * 0.6 + 12 + j * 9} cy={y + r * 0.6 + 12 + (j % 2) * 4} r={4.5}
                    fill={c.gone ? C.gone : c.golden ? C.gold : C.red} stroke="#fff" strokeWidth={1} />
                ))}
              </g>
            )}
            <FruitDot x={x} y={y} r={r} fruit={f} onOpen={open} />
          </g>
        );
      })}
      {hidden > 0 && (() => {
        const [x, y] = spots[shown.length];
        return (
          <g aria-label={tr('Mais {0} frutos', hidden)} role="img">
            <circle cx={x} cy={y} r={r} fill="#3B6D11" />
            <text x={x} y={y + 4.5} textAnchor="middle" className="tf-more" fontSize={12}>+{hidden}</text>
          </g>
        );
      })()}

      {/* Você, no tronco */}
      <circle cx={170} cy={222} r={21} className="tree-me" />
      <text x={170} y={228} textAnchor="middle" className="tf-me" fontSize={15}>{initials(data.person.name)}</text>
      <text x={198} y={226} className="t-main" fontSize={12.5}>{meLabel}</text>

      {/* Chão e raiz: quem trouxe */}
      <line x1={50} y1={262} x2={290} y2={262} className="tree-ground" />
      {root && (
        <g>
          <path d="M162 262 C155 272 140 278 124 282 M178 262 C185 272 200 278 216 282 M170 262 L170 284" stroke={C.trunk} strokeWidth={4} fill="none" strokeLinecap="round" />
          {root.type === 'pessoa' && root.person ? (
            <g className="tree-fruit is-link" role="link" tabIndex={0} aria-label={tr('Raiz: {0} trouxe', root.person.name)}
              onClick={() => open(root.person!.id)} onKeyDown={e => { if (e.key === 'Enter') open(root.person!.id); }}>
              <circle cx={170} cy={303} r={18} className="tree-root" />
              <text x={170} y={308} textAnchor="middle" className="tf-root" fontSize={13}>{initials(root.person.name)}</text>
            </g>
          ) : (
            <circle cx={170} cy={303} r={16} className={root.type === 'pendente' ? 'tree-root-wait' : 'tree-root-other'} />
          )}
          {root.type === 'pendente' && <text x={170} y={308} textAnchor="middle" className="t-muted" fontSize={14}>?</text>}
          <text x={196} y={298} className="t-muted" fontSize={11.5}>{root.type === 'pendente' ? tr('Aguardando##raiz') : tr('Raiz')}</text>
          <text x={196} y={313} className="t-main" fontSize={12.5}>
            {root.type === 'pessoa' ? (data.own ? tr('{0} te trouxe', firstName(root.person?.name)) : tr('{0} trouxe', firstName(root.person?.name)))
              : root.type === 'pendente' ? tr('{0} confirmar', firstName(root.person?.name))
                : root.label}
          </text>
        </g>
      )}
    </svg>
  );
};

/* ─── Convidar: link pessoal + QR ───────────────────────────── */
export const InviteDialog: React.FC<{ path: string; onClose: () => void }> = ({ path, onClose }) => {
  const url = `${window.location.origin}${path}`;
  const [qr, setQr] = useState('');
  useEffect(() => { QRCode.toDataURL(url, { margin: 2, width: 560, errorCorrectionLevel: 'M' }).then(setQr).catch(() => setQr('')); }, [url]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); notify(tr('Link copiado'), 'success'); } catch { notify(tr('Não foi possível copiar. Segure o link para copiar.'), 'warning'); }
  };
  const share = async () => {
    try { await (navigator as any).share({ title: tr('Vem pra mocidade!'), text: tr('Cria a sua conta na nossa mocidade:'), url }); } catch { /* cancelado */ }
  };
  return (
    <Modal title={tr('Convidar para a mocidade')} onClose={onClose} width={420}>
      <p className="muted" style={{ marginTop: 0 }}>{tr('Quem criar a conta por este link vira um fruto na sua árvore, na hora.')}</p>
      <div className="tree-qr">{qr ? <img src={qr} alt={tr('QR do seu convite')} /> : <div className="tree-qr-wait" />}</div>
      <p className="tree-link" aria-label={tr('Seu link')}>{url}</p>
      <div className="tree-actions">
        <button type="button" className="uk-button uk-button-primary" onClick={copy}><Icon name="copy" size={16} /> {tr('Copiar link')}</button>
        {typeof navigator !== 'undefined' && (navigator as any).share && (
          <button type="button" className="uk-button uk-button-default" onClick={share}><Icon name="share" size={16} /> {tr('Compartilhar')}</button>
        )}
      </div>
      <p className="muted" style={{ fontSize: '13px', marginBottom: 0 }}>{tr('A partir de 13 anos o jovem cria a conta sozinho. Menores de 13 são cadastrados pela liderança, com a autorização dos pais. Depois eles respondem "Quem te trouxe?" no app.')}</p>
    </Modal>
  );
};

/* ─── "Quem te trouxe pra igreja?" ──────────────────────────── */
export const OriginDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<TreePerson[]>([]);
  const [picked, setPicked] = useState<TreePerson | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return; }
    const t = setTimeout(() => { api.treePeople(q.trim()).then(res => setFound(res.data || [])).catch(() => setFound([])); }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const send = async (type: string, userId?: string) => {
    if (saving) return;
    setSaving(true);
    try {
      await api.treeOrigin(type, userId);
      notify(type === 'pessoa' ? tr('Pronto! Assim que confirmar, aparece na sua árvore.') : tr('Resposta guardada'), 'success');
      treeChanged();
      onClose();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível guardar'));
    } finally {
      setSaving(false);
    }
  };

  if (picked) {
    return (
      <Modal title={tr('Quem te trouxe pra igreja?')} onClose={onClose} width={420}>
        <div className="tree-picked">
          <Avatar name={picked.name} profileImage={picked.profileImage} size={56} />
          <p><strong>{picked.name}</strong></p>
          <p className="muted">{tr('Vamos perguntar para {0}. Quando confirmar, aparece na árvore de vocês dois.', withArt(picked))}</p>
        </div>
        <div className="tree-actions">
          <button type="button" className="uk-button uk-button-primary" disabled={saving} onClick={() => send('pessoa', picked.id)}>{tr('Confirmar')}</button>
          <button type="button" className="uk-button uk-button-default" onClick={() => setPicked(null)}>{tr('Voltar')}</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={tr('Quem te trouxe pra igreja?')} onClose={onClose} width={420}>
      <label className="visually-hidden" htmlFor="tree-search">{tr('Nome de quem te trouxe')}</label>
      <div className="tree-search">
        <Icon name="search" size={16} />
        <input id="tree-search" className="uk-input" placeholder={tr('Digite o nome')} value={q} onChange={e => setQ(e.target.value)} data-autofocus autoComplete="off" />
      </div>
      {found.length > 0 && (
        <ul className="tree-found">
          {found.map(p => (
            <li key={p.id}>
              <button type="button" onClick={() => setPicked(p)}>
                <Avatar name={p.name} profileImage={p.profileImage} size={34} />
                <span>{p.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && !found.length && <p className="muted" style={{ fontSize: '14px' }}>{tr('Ninguém com esse nome na mocidade.')}</p>}
      <p className="tree-or">{tr('ou')}</p>
      <div className="tree-options">
        <button type="button" className="uk-button uk-button-default" disabled={saving} onClick={() => send('sozinho')}>{tr('Vim sozinho(a)')}</button>
        <button type="button" className="uk-button uk-button-default" disabled={saving} onClick={() => send('familia')}>{tr('Minha família')}</button>
        <button type="button" className="uk-button uk-button-default" disabled={saving} onClick={() => send('outra')}>{tr('Outra pessoa')}</button>
      </div>
      <p className="muted" style={{ fontSize: '13px', marginBottom: 0 }}>{tr('Responder não é obrigatório.')}</p>
    </Modal>
  );
};

/* ─── "Você trouxe o(a) Fulano?" Sim / Não ─────────────────── */
export const TreeRequest: React.FC<{ request: { id: string; person: TreePerson }; more?: number }> = ({ request, more = 0 }) => {
  const [saving, setSaving] = useState(false);
  const reply = async (yes: boolean) => {
    if (saving) return;
    setSaving(true);
    try {
      const res = await api.treeAnswer(request.id, yes);
      if (yes && res.data?.confirmed) notify(tr('{0} entrou na sua árvore 🌱', firstName(request.person.name)), 'success');
      else if (yes && res.data?.blocked) notify(tr('Não virou fruto: essa conta parece repetida. A liderança vai conferir.'), 'warning');
      treeChanged();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível responder'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="tree-request">
      <Avatar name={request.person.name} profileImage={request.person.profileImage} size={48} />
      <div className="tree-request-text">
        <strong>{tr('Você trouxe {0}?', withArt(request.person))}</strong>
        <span className="muted">{tr('{0} disse que foi você que trouxe pra igreja.{1}', request.person.name, more <= 0 ? '' : more === 1 ? tr(' (+1 pedido)') : tr(' (+{0} pedidos)', more))}</span>
      </div>
      <div className="tree-actions">
        <button type="button" className="uk-button uk-button-primary" disabled={saving} onClick={() => reply(true)}>{tr('Sim')}</button>
        <button type="button" className="uk-button uk-button-default" disabled={saving} onClick={() => reply(false)}>{tr('Não')}</button>
      </div>
    </div>
  );
};

export const useTreeState = () => {
  const [state, setState] = useState<TreeState | null>(null);
  const load = useCallback(() => { api.getTree().then(res => setState(res.data)).catch(() => setState(null)); }, []);
  useEffect(() => { load(); }, [load]);
  useTreeEvent(load);
  return state;
};

/* ─── Cartão do feed: pedidos para confirmar ou a pergunta ──── */
const ASK_KEY = 'tree_ask_later_at';
const askedRecently = () => {
  try { return Date.now() - Number(localStorage.getItem(ASK_KEY) || 0) < 3 * 24 * 3600 * 1000; } catch { return false; }
};
export const TreeFeedCard: React.FC = () => {
  const state = useTreeState();
  const [later, setLater] = useState(askedRecently());
  const [asking, setAsking] = useState(false);
  if (!state) return null;
  if (state.requests.length) {
    return (
      <section className="card tree-card" aria-label={tr('Árvore da Mocidade')}>
        <p className="tree-card-kicker"><Icon name="tree" size={16} /> {tr('Árvore da Mocidade')}</p>
        <TreeRequest request={state.requests[0]} more={state.requests.length - 1} />
      </section>
    );
  }
  if (!state.asks || later) return null;
  return (
    <section className="card tree-card" aria-label={tr('Árvore da Mocidade')}>
      <p className="tree-card-kicker"><Icon name="tree" size={16} /> {tr('Árvore da Mocidade')}</p>
      <div className="tree-ask">
        <strong>{tr('Quem te trouxe pra igreja?')}</strong>
        <span className="muted">{tr('A pessoa vira a raiz da sua árvore.')}</span>
      </div>
      <div className="tree-actions">
        <button type="button" className="uk-button uk-button-primary" onClick={() => setAsking(true)}>{tr('Responder')}</button>
        <button type="button" className="uk-button uk-button-default" onClick={() => { try { localStorage.setItem(ASK_KEY, String(Date.now())); } catch { /* sem armazenamento */ } setLater(true); }}>{tr('Agora não')}</button>
      </div>
      {asking && <OriginDialog onClose={() => setAsking(false)} />}
    </section>
  );
};

/* ─── O bloco da árvore no perfil ───────────────────────────── */
export const TreeProfile: React.FC<{ userId: string; heading?: boolean }> = ({ userId, heading = true }) => {
  const [data, setData] = useState<TreeProfileData | null>(null);
  const [inviting, setInviting] = useState(false);
  const [asking, setAsking] = useState(false);
  const load = useCallback(() => { api.getTreeProfile(userId).then(res => setData(res.data)).catch(() => setData(null)); }, [userId]);
  useEffect(() => { load(); }, [load]);
  useTreeEvent(load);
  if (!data) return null;
  const next = data.level.next;
  const progress = next ? Math.round((data.total / (data.total + next.missing)) * 100) : 100;
  const kids = data.fruits.filter(f => !f.gone && f.person);
  return (
    <section className="tree-profile" aria-label={tr('Árvore da Mocidade')}>
      <div className="tree-head">
        {heading ? <h2 className="list-label" style={{ fontSize: '14px', margin: 0 }}>{tr('Árvore da Mocidade')}</h2> : <span />}
        <span className="muted">{data.total} {data.total === 1 ? tr('fruto') : tr('frutos')}</span>
      </div>
      <TreeDrawing data={data} />
      <div className="tree-legend" aria-hidden="true">
        <span><i style={{ background: C.gold }} />{tr('veio ao culto')}</span>
        <span><i style={{ background: C.red }} />{tr('criou conta')}</span>
        <span><i style={{ background: C.gone }} />{tr('um fruto (saiu)')}</span>
      </div>
      <div className="tree-level">
        <div className="tree-level-row">
          <strong>{data.level.name}</strong>
          {data.reach > data.total && <span className="muted">{trx('Alcançou {0} pessoas', data.reach)}</span>}
        </div>
        <span className="muted">
          {next ? (next.missing === 1 ? tr('Falta 1 fruto para {0}', next.name) : tr('Faltam {0} frutos para {1}', next.missing, next.name)) : tr('O nível mais alto da árvore')}
        </span>
        <div className="tree-bar"><div style={{ width: `${progress}%` }} /></div>
      </div>
      {data.seals.length > 0 && (
        <div className="tree-seals">{data.seals.map(s => <span key={s} className="tree-seal">✨ {s}</span>)}</div>
      )}
      {kids.length > 0 && (
        <ul className="tree-kids" aria-label={tr('Frutos')}>
          {kids.map(f => (
            <li key={f.id}>
              <Link to={`/profile/${f.person!.id}`}>
                <Avatar name={f.person!.name} profileImage={f.person!.profileImage} size={30} />
                <span className="tree-kid-name">{f.person!.name}</span>
                <span className={`tree-kid-tag${f.golden ? ' is-gold' : ''}`}>{f.golden ? tr('Dourado') : tr('Criou conta')}</span>
                {(f.children.length + f.more) > 0 && <span className="muted tree-kid-more">{tr('trouxe {0}', f.children.length + f.more)}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {data.own && (
        <div className="tree-actions">
          {data.invite && <button type="button" className="uk-button uk-button-primary" onClick={() => setInviting(true)}><Icon name="qr" size={16} /> {tr('Convidar')}</button>}
          {data.asks && <button type="button" className="uk-button uk-button-default" onClick={() => setAsking(true)}>{tr('Quem te trouxe?')}</button>}
        </div>
      )}
      {inviting && data.invite && <InviteDialog path={data.invite} onClose={() => setInviting(false)} />}
      {asking && <OriginDialog onClose={() => setAsking(false)} />}
    </section>
  );
};
