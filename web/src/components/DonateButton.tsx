import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import UIkit from 'uikit';
import QRCode from 'qrcode';
import { useAuth } from '../context/AuthContext';
import { canOpen } from '../lib/cargos';
import { money } from '../lib/format';
import { pixPayload } from '../lib/pix';
import { DonationConfig, DonationMethod, loadDonations } from '../lib/donations';
import Icon from './Icon';
import Modal from './Modal';
import CampaignBar, { Campaign } from './CampaignBar';
import { OPEN_DONATE_EVENT } from './CashPanels';
import { api } from '../services/api';
import { tr, trx } from '../lib/i18n';

const PRESETS = [1, 5, 10, 20];
// O último botão é "50+": abre um campo para a pessoa escrever o valor
const MORE = 50;

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });
const copy = async (text: string, what: string) => {
  try {
    await navigator.clipboard.writeText(text);
    notify(tr('{0} copiado', what), 'success');
  } catch {
    notify(tr('Não foi possível copiar'));
  }
};

// QR Pix com o valor já preenchido (o Pix só existe em reais)
const PixQr: React.FC<{ method: DonationMethod; amount: number }> = ({ method, amount }) => {
  const code = pixPayload({ key: method.pixKey!, name: method.pixName || '', city: method.pixCity || '', amount });
  const [src, setSrc] = useState('');
  useEffect(() => { QRCode.toDataURL(code, { margin: 1, width: 400 }).then(setSrc).catch(() => setSrc('')); }, [code]);
  return (
    <div className="donate-qr">
      {src && <img className="donate-qr-img" src={src} alt={tr('QR Code Pix de {0}', money(amount, 'BRL'))} />}
      <p className="form-hint" style={{ margin: 0 }}>{tr('Leia no app do banco: o valor já vem preenchido.')}</p>
      <button type="button" className="uk-button uk-button-default uk-button-small" onClick={() => copy(code, tr('Código Pix'))}>
        <Icon name="copy" size={16} /> {tr('Pix copia e cola')}
      </button>
    </div>
  );
};

const DonateDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { user } = useAuth();
  const [config, setConfig] = useState<DonationConfig | null>(null);
  const [amount, setAmount] = useState<number | null>(null);
  const [other, setOther] = useState(false);
  const [typed, setTyped] = useState(String(MORE));
  const [step, setStep] = useState<'amount' | 'pay' | 'claim' | 'done'>('amount');
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [campaignId, setCampaignId] = useState('');
  // "Já doei": o valor que de facto doou, o print do comprovante e uma mensagem
  const [claimAmount, setClaimAmount] = useState('');
  const [proof, setProof] = useState<File | null>(null);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    loadDonations(true).then(setConfig);
    api.getActiveCampaigns().then(res => setCampaigns(res.data?.campaigns || [])).catch(() => setCampaigns([]));
  }, []);

  const currency = config?.currency || 'USD';
  const value = other ? Number(typed.replace(',', '.')) : amount;
  const valid = !!value && value > 0 && value <= 1_000_000;
  const campaign = campaigns.find(c => c.id === campaignId);

  const sendClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      await api.createDonationClaim({ amount: claimAmount, campaignId: campaignId || undefined, note: note.trim() || undefined }, proof);
      setStep('done');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível enviar o aviso'));
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal title={tr('Fazer uma doação')} onClose={onClose} width={500}>
      {step === 'amount' ? (
        <>
          <p className="donate-lead">{config?.message || tr('A sua oferta ajuda a comunidade a continuar o trabalho. Escolha o valor.')}</p>
          {campaigns.length > 0 && (
            <fieldset className="donate-dest">
              <legend className="form-label">{tr('Para onde vai a sua oferta?')}</legend>
              <label className={`donate-dest-option${!campaignId ? ' is-on' : ''}`}>
                <input type="radio" name="donate-dest" checked={!campaignId} onChange={() => setCampaignId('')} />
                <span className="donate-dest-general">{tr('Oferta geral da comunidade')}</span>
              </label>
              {campaigns.map(c => (
                <label key={c.id} className={`donate-dest-option${campaignId === c.id ? ' is-on' : ''}`}>
                  <input type="radio" name="donate-dest" checked={campaignId === c.id} onChange={() => setCampaignId(c.id)} />
                  <CampaignBar campaign={c} currency={currency} compact />
                </label>
              ))}
            </fieldset>
          )}
          <div className="donate-amounts" role="group" aria-label={tr('Valor da doação')}>
            {PRESETS.map(v => (
              <button key={v} type="button" className={`donate-amount${!other && amount === v ? ' is-on' : ''}`} aria-pressed={!other && amount === v}
                onClick={() => { setOther(false); setAmount(v); }}>
                {money(v, currency, 0)}
              </button>
            ))}
            <button type="button" className={`donate-amount${other ? ' is-on' : ''}`} aria-pressed={other} onClick={() => setOther(true)}>
              {money(MORE, currency, 0)}+
            </button>
          </div>
          {other && (
            <div style={{ marginTop: '16px' }}>
              <label className="form-label" htmlFor="donate-value">{tr('Quanto quer doar?')}</label>
              <input id="donate-value" className="form-input" type="number" inputMode="decimal" min="1" step="0.01" autoFocus
                value={typed} onChange={e => setTyped(e.target.value)} />
            </div>
          )}
          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={onClose}>{tr('Cancelar')}</button>
            <button type="button" className="form-btn primary" disabled={!valid || !config} onClick={() => setStep('pay')}>{tr('Continuar')}</button>
          </div>
        </>
      ) : step === 'pay' ? (
        <>
          <p className="donate-total">{campaign
            ? trx('Doação de {0} para {1}', <strong>{money(value!, currency)}</strong>, <strong>{campaign.title}</strong>)
            : trx('Doação de {0}', <strong>{money(value!, currency)}</strong>)}</p>
          {config!.methods.length === 0 ? (
            <div className="donate-method">
              <p style={{ margin: 0 }}>{tr('A comunidade ainda não indicou as contas para receber doações.')}</p>
              {canOpen(user, 'tesoureiro') && (
                <Link to="/painel/doacoes" className="uk-button uk-button-primary" style={{ marginTop: '12px' }} onClick={onClose}>{tr('Configurar as formas de doar')}</Link>
              )}
            </div>
          ) : config!.methods.map(m => {
            const pixQr = !!m.pixKey && currency === 'BRL';
            return (
              <section key={m.id} className="donate-method" aria-label={m.label}>
                <h3>{m.label}</h3>
                {m.details && (
                  <>
                    <p className="donate-details">{m.details}</p>
                    <button type="button" className="link-btn" onClick={() => copy(m.details!, tr('Dados'))}>{tr('Copiar dados')}</button>
                  </>
                )}
                {m.pixKey && !pixQr && (
                  <p className="donate-details">{trx('Chave Pix: {0}', <strong>{m.pixKey}</strong>)}{' '}
                    <button type="button" className="link-btn" onClick={() => copy(m.pixKey!, tr('Chave Pix'))}>{tr('Copiar')}</button>
                  </p>
                )}
                {pixQr ? <PixQr method={m} amount={value!} /> : m.qrUrl && (
                  <div className="donate-qr">
                    <img className="donate-qr-img" src={m.qrUrl} alt={tr('QR Code para doar por {0}', m.label)} />
                    <p className="form-hint" style={{ margin: 0 }}>{tr('Leia no app do banco e indique {0}.', money(value!, currency))}</p>
                  </div>
                )}
              </section>
            );
          })}
          <p className="form-hint">{tr('Depois de doar, toque em "Já doei" e mande o print: a tesouraria confirma e você recebe um aviso.')}</p>
          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={() => setStep('amount')}>{tr('Voltar')}</button>
            <button type="button" className="form-btn primary" disabled={!config?.methods.length}
              onClick={() => { setClaimAmount(String(value)); setStep('claim'); }}>
              <Icon name="check" size={18} /> {tr('Já doei')}
            </button>
          </div>
        </>
      ) : step === 'claim' ? (
        <form onSubmit={sendClaim}>
          <p className="donate-lead">{campaign
            ? trx('Avise a tesouraria da sua oferta para {0}. Com o print, a confirmação é mais rápida.', <strong>{campaign.title}</strong>)
            : tr('Avise a tesouraria. Com o print, a confirmação é mais rápida.')}</p>
          <label className="form-label" htmlFor="claim-amount">{trx('Quanto você doou? ({0})', currency)}</label>
          <input id="claim-amount" className="form-input" type="number" inputMode="decimal" min="0.01" step="0.01" required
            value={claimAmount} onChange={e => setClaimAmount(e.target.value)} />
          <label className="form-label" htmlFor="claim-proof" style={{ marginTop: '14px' }}>{trx('Print do comprovante {0}', <span className="faint" style={{ fontWeight: 400 }}>{tr('(recomendado)')}</span>)}</label>
          <input id="claim-proof" className="form-input donate-file" type="file" accept="image/*,application/pdf"
            onChange={e => setProof(e.target.files?.[0] || null)} />
          <label className="form-label" htmlFor="claim-note" style={{ marginTop: '14px' }}>{trx('Mensagem {0}', <span className="faint" style={{ fontWeight: 400 }}>{tr('(opcional)')}</span>)}</label>
          <input id="claim-note" className="form-input" maxLength={300} placeholder={tr('Ex.: mandei pelo Zelle às 20h')}
            value={note} onChange={e => setNote(e.target.value)} />
          <p className="form-hint">{tr('Só você e a tesouraria veem o comprovante.')}</p>
          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={() => setStep('pay')}>{tr('Voltar')}</button>
            <button type="submit" className="form-btn primary" disabled={sending || !(Number(claimAmount) > 0)}>{sending ? tr('Enviando…') : tr('Avisar a tesouraria')}</button>
          </div>
        </form>
      ) : (
        <div className="donate-done">
          <span className="donate-done-icon" aria-hidden="true"><Icon name="heart" size={28} strokeWidth={2} /></span>
          <p className="donate-done-title">{tr('Obrigado pela sua oferta!')}</p>
          <p className="donate-lead">{campaign
            ? tr('A tesouraria vai confirmar. Quando confirmar, você recebe um aviso no sino e a barra da campanha sobe.')
            : tr('A tesouraria vai confirmar. Quando confirmar, você recebe um aviso no sino.')}</p>
          <div className="form-btn-row">
            <button type="button" className="form-btn primary" onClick={onClose}>{tr('Concluir')}</button>
          </div>
        </div>
      )}
    </Modal>
  );
};

/** Abre a janela de doar, de qualquer página. */
export const openDonate = () => window.dispatchEvent(new Event(OPEN_DONATE_EVENT));

/** Botão "Doar": fica na Comunidade, com o caixa e a meta. No "Mais" há um atalho. */
export const DonateButton: React.FC = () => (
  <button type="button" className="uk-button uk-button-success donate-open" onClick={openDonate}>
    <Icon name="heart" size={18} strokeWidth={2} /> {tr('Doar')}
  </button>
);

/** A janela de doar, montada uma vez na moldura da app. */
const DonateHost: React.FC = () => {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_DONATE_EVENT, show);
    return () => window.removeEventListener(OPEN_DONATE_EVENT, show);
  }, []);
  if (!user?.churchId || !open) return null;
  return <DonateDialog onClose={() => setOpen(false)} />;
};

export default DonateHost;
