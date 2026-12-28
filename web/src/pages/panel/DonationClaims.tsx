import React, { useEffect, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../../services/api';
import { money as formatMoney } from '../../lib/format';
import Avatar from '../../components/Avatar';
import Icon from '../../components/Icon';
import Modal from '../../components/Modal';
import PageHeader from '../../components/PageHeader';
import EmptyState from '../../components/EmptyState';
import { tr, trx, trData, trKey, LOCALE } from '../../lib/i18n';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

interface Claim {
  id: string;
  amountCents: number;
  note?: string | null;
  status: 'pending' | 'confirmed' | 'rejected';
  reason?: string | null;
  hasProof: boolean;
  createdAt: string;
  reviewedAt?: string | null;
  campaign?: { id: string; title: string } | null;
  user: { id: string; name: string; profileImage?: string | null };
}

const when = (iso: string) => new Date(iso).toLocaleString(LOCALE, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const STATUS_LABEL = { pending: tr('À espera'), confirmed: tr('Confirmada'), rejected: tr('Não confirmada') };

// O motivo fica gravado em português; cada pessoa vê estes no seu idioma (os que alguém escreveu ficam iguais)
const REASONS: string[] = [
  trKey('O valor ainda não chegou à conta'),
  trKey('O comprovante não está legível: mande de novo'),
  trKey('O valor é diferente do comprovante'),
];
const shownReason = (reason: string) => (REASONS.includes(reason) ? trData(reason) : reason);
const storedReason = (shown: string) => REASONS.find(r => trData(r) === shown.trim()) || shown;

/** Tesouraria: os "Já doei" dos membros. Confirmar cria o lançamento de entrada; não confirmar avisa com o motivo. */
const DonationClaims = () => {
  const [view, setView] = useState<'pending' | 'all'>('pending');
  const [claims, setClaims] = useState<Claim[] | null>(null);
  const [currency, setCurrency] = useState('USD');
  const [proof, setProof] = useState<{ claim: Claim; file: { url: string; type: string } | null } | null>(null);
  const [confirming, setConfirming] = useState<{ claim: Claim; amount: string } | null>(null);
  const [rejecting, setRejecting] = useState<{ claim: Claim; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    setClaims(null);
    api.getDonationClaims(view)
      .then(res => { setClaims(res.data.claims || []); setCurrency(res.data.currency || 'USD'); })
      .catch(err => { setClaims([]); notify(err.message || tr('Não foi possível carregar as doações')); });
  };
  useEffect(load, [view]);

  const money = (cents: number) => formatMoney(cents / 100, currency);

  const openProof = async (claim: Claim) => {
    setProof({ claim, file: null });
    const file = await api.getDonationProof(claim.id);
    if (!file) { notify(tr('Não foi possível abrir o comprovante')); setProof(null); return; }
    setProof(p => (p && p.claim.id === claim.id ? { claim, file } : p));
  };
  const closeProof = () => {
    if (proof?.file) URL.revokeObjectURL(proof.file.url);
    setProof(null);
  };

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirming) return;
    setBusy(true);
    try {
      await api.confirmDonationClaim(confirming.claim.id, { amount: confirming.amount });
      notify(tr('Doação de {0} confirmada e lançada', confirming.claim.user.name), 'success');
      setConfirming(null);
      load();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível confirmar'));
    } finally {
      setBusy(false);
    }
  };

  const reject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejecting) return;
    setBusy(true);
    try {
      await api.rejectDonationClaim(rejecting.claim.id, storedReason(rejecting.reason));
      notify(tr('{0} foi avisado(a)', rejecting.claim.user.name), 'success');
      setRejecting(null);
      load();
    } catch (err: any) {
      notify(err.message || tr('Não foi possível enviar'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title={tr('Confirmar doações')} subtitle={tr('Quem doou toca em "Já doei" e manda o print. Confira na conta e confirme: vira lançamento de entrada.')} />

      <div className="bible-segment cong-filter" role="tablist" aria-label={tr('Mostrar')}>
        {([['pending', tr('À espera')], ['all', tr('Todas')]] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} className={`bible-segment-btn${view === id ? ' is-active' : ''}`} onClick={() => setView(id)}>{label}</button>
        ))}
      </div>

      <div className="card">
        {claims === null ? (
          <div className="loading-block"><span uk-spinner="ratio: 0.8"></span></div>
        ) : claims.length === 0 ? (
          <EmptyState icon="check" title={view === 'pending' ? tr('Nenhuma doação à espera') : tr('Ainda não há doações avisadas')}
            text={tr('Quando alguém tocar em "Já doei", aparece aqui e você recebe um aviso.')} />
        ) : claims.map(c => (
          <div key={c.id} className="list-row claim-row">
            <Avatar name={c.user.name} profileImage={c.user.profileImage || undefined} size={40} />
            <span className="list-row-body">
              <span className="list-row-title"><span className="truncate">{c.user.name}</span></span>
              <span className="list-row-meta" style={{ display: 'block' }}>
                {when(c.createdAt)}{c.campaign ? ` · ${c.campaign.title}` : tr(' · Oferta geral')}
              </span>
              {c.note && <span className="claim-note">“{c.note}”</span>}
              {c.status !== 'pending' && (
                <span className={`claim-status is-${c.status}`}>{STATUS_LABEL[c.status]}{c.reason ? `: ${shownReason(c.reason)}` : ''}</span>
              )}
            </span>
            <span className="claim-side">
              <strong className="claim-amount">{money(c.amountCents)}</strong>
              <span className="claim-actions">
                {c.hasProof && (
                  <button type="button" className="uk-button uk-button-default uk-button-small" onClick={() => void openProof(c)}>
                    <Icon name="image" size={16} /> {tr('Print')}
                  </button>
                )}
                {c.status === 'pending' && (
                  <>
                    <button type="button" className="uk-button uk-button-default uk-button-small" onClick={() => setRejecting({ claim: c, reason: '' })}>{tr('Não chegou')}</button>
                    <button type="button" className="uk-button uk-button-primary uk-button-small" onClick={() => setConfirming({ claim: c, amount: (c.amountCents / 100).toFixed(2) })}>
                      <Icon name="check" size={16} /> {tr('Confirmar')}
                    </button>
                  </>
                )}
              </span>
            </span>
          </div>
        ))}
      </div>

      {proof && (
        <Modal title={tr('Comprovante · {0}', proof.claim.user.name)} onClose={closeProof} width={560}>
          {!proof.file ? <div className="loading-block"><span uk-spinner="ratio: 0.8"></span></div>
            : proof.file.type === 'application/pdf'
              ? <a className="uk-button uk-button-default" href={proof.file.url} target="_blank" rel="noreferrer"><Icon name="file-pdf" size={18} /> {tr('Abrir o PDF do comprovante')}</a>
              : <img className="claim-proof" src={proof.file.url} alt={tr('Comprovante de {0}', proof.claim.user.name)} />}
          <p className="form-hint">{trx('Valor avisado: {0}', <strong>{money(proof.claim.amountCents)}</strong>)}</p>
        </Modal>
      )}

      {confirming && (
        <Modal title={tr('Confirmar doação')} onClose={() => setConfirming(null)} width={460} onSubmit={confirm}>
          <p style={{ marginTop: 0 }}>
            {trx('{0} avisou {1}{2}. Confira na conta e, se chegou um valor diferente, corrija.', confirming.claim.user.name, <strong>{money(confirming.claim.amountCents)}</strong>, confirming.claim.campaign ? <> {trx('para {0}', <strong>{confirming.claim.campaign.title}</strong>)}</> : '')}
          </p>
          <label className="form-label" htmlFor="claim-confirm-amount">{trx('Valor que chegou ({0})', currency)}</label>
          <input id="claim-confirm-amount" className="form-input" type="number" inputMode="decimal" min="0.01" step="0.01" required data-autofocus
            value={confirming.amount} onChange={e => setConfirming({ ...confirming, amount: e.target.value })} />
          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={() => setConfirming(null)}>{tr('Cancelar')}</button>
            <button type="submit" className="form-btn primary" disabled={busy}>{busy ? tr('Confirmando…') : tr('Confirmar e lançar')}</button>
          </div>
        </Modal>
      )}

      {rejecting && (
        <Modal title={tr('Não confirmar')} onClose={() => setRejecting(null)} width={460} onSubmit={reject}>
          <p style={{ marginTop: 0 }}>{tr('{0} recebe um aviso com o motivo.', rejecting.claim.user.name)}</p>
          <label className="form-label" htmlFor="claim-reason">{tr('Motivo')}</label>
          <input id="claim-reason" className="form-input" maxLength={200} required data-autofocus list="claim-reasons"
            placeholder={tr('Ex.: o valor ainda não chegou à conta')} value={rejecting.reason} onChange={e => setRejecting({ ...rejecting, reason: e.target.value })} />
          <datalist id="claim-reasons">
            {REASONS.map(r => <option key={r} value={trData(r)} />)}
          </datalist>
          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={() => setRejecting(null)}>{tr('Cancelar')}</button>
            <button type="submit" className="form-btn primary" disabled={busy || !rejecting.reason.trim()}>{busy ? tr('Enviando…') : tr('Avisar')}</button>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default DonationClaims;
