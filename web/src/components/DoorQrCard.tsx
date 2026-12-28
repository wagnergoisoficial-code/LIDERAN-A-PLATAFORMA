import React, { useEffect, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../services/api';
import Icon from './Icon';
import Modal from './Modal';
import { LOCATION_DENIED, doorPoster, doorUrl, posterFileName, whereAmI } from '../lib/doorQr';
import { tr } from '../lib/i18n';

interface DoorQr {
  id: string; name: string; key: string; located: boolean; locationSetAt?: string | null;
  address?: string | null; latitude?: number | null; longitude?: number | null;
}

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });
const mapLink = (d: DoorQr) => `https://www.google.com/maps/search/?api=1&query=${d.latitude},${d.longitude}`;

/** Painel de presença: o QR fixo da porta de cada igreja e o local onde ele vale (pelo endereço ou pelo GPS). */
const DoorQrCard = () => {
  const [doors, setDoors] = useState<DoorQr[] | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [poster, setPoster] = useState<{ name: string; src: string } | null>(null);
  const [editing, setEditing] = useState<DoorQr | null>(null);
  const [address, setAddress] = useState('');
  const [addressError, setAddressError] = useState('');

  useEffect(() => {
    api.getDoorQrs().then(res => setDoors(res.data || [])).catch(() => setDoors([]));
  }, []);

  if (!doors || doors.length === 0) return null;

  const replace = (saved: DoorQr) => setDoors(list => (list || []).map(d => (d.id === saved.id ? saved : d)));

  const saveHere = async (door: DoorQr) => {
    if (!confirm(tr('Você está dentro da {0} agora?\n\nO QR da porta só vai funcionar perto deste lugar.', door.name))) return;
    setSaving(door.id);
    try {
      const here = await whereAmI();
      const res = await api.saveDoorLocation(door.id, here);
      replace(res.data);
      notify(tr('Local da {0} salvo. O QR da porta já funciona.', door.name), 'success');
    } catch (err: any) {
      notify(err.message === 'DENIED' ? LOCATION_DENIED : err.message || tr('Não foi possível salvar o local'));
    } finally {
      setSaving(null);
    }
  };

  const openAddress = (door: DoorQr) => {
    setEditing(door);
    setAddress('');
    setAddressError('');
  };

  const saveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(editing.id);
    setAddressError('');
    try {
      const res = await api.saveDoorAddress(editing.id, address.trim());
      replace(res.data);
      setEditing(null);
      notify(tr('Endereço da {0} salvo. O QR da porta já funciona.', editing.name), 'success');
    } catch (err: any) {
      setAddressError(err.message || tr('Não foi possível salvar o endereço'));
    } finally {
      setSaving(null);
    }
  };

  const openPoster = async (door: DoorQr) => {
    try {
      setPoster({ name: door.name, src: await doorPoster(door.name, doorUrl(door.id, door.key)) });
    } catch {
      notify(tr('Não foi possível montar o QR'));
    }
  };

  return (
    <section className="card door-card" aria-labelledby="door-title">
      <h2 id="door-title" className="door-title"><Icon name="qr" size={20} /> {tr('QR da porta')}</h2>
      <p className="muted door-hint">{tr('Imprima e cole na porta de cada igreja. A presença só vale com o celular dentro da igreja.')}</p>
      <ul className="door-list">
        {doors.map(door => (
          <li key={door.id} className="door-row">
            <span className="door-name">
              <strong>{door.name}</strong>
              {door.located ? (
                <span className="door-ok">
                  <Icon name="check" size={14} />
                  <span>
                    {door.address ? door.address : tr('Local salvo pelo GPS')}
                    {door.latitude != null && door.longitude != null && <> · <a href={mapLink(door)} target="_blank" rel="noopener noreferrer">{tr('ver no mapa')}</a></>}
                  </span>
                </span>
              ) : (
                <span className="door-warn"><Icon name="warning" size={14} /> {tr('Falta o endereço: sem ele, o QR não funciona')}</span>
              )}
            </span>
            <span className="door-actions">
              <button type="button" className={`uk-button uk-button-small ${door.located ? 'uk-button-default' : 'uk-button-primary'}`}
                onClick={() => openAddress(door)} disabled={saving === door.id}>
                <Icon name="pencil" size={16} /> {door.located ? tr('Trocar endereço') : tr('Digitar endereço')}
              </button>
              <button type="button" className="uk-button uk-button-small uk-button-default" onClick={() => saveHere(door)} disabled={saving === door.id}>
                <Icon name="location" size={16} /> {saving === door.id && !editing ? tr('Salvando…') : tr('Estou na igreja')}
              </button>
              <button type="button" className="uk-button uk-button-small uk-button-default" onClick={() => openPoster(door)}>
                <Icon name="download" size={16} /> {tr('QR para imprimir')}
              </button>
            </span>
          </li>
        ))}
      </ul>

      {editing && (
        <Modal title={tr('Endereço · {0}', editing.name)} onClose={() => setEditing(null)} onSubmit={saveAddress}
          footer={<>
            <button type="button" className="uk-button uk-button-default" onClick={() => setEditing(null)}>{tr('Cancelar')}</button>
            <button type="submit" className="uk-button uk-button-primary" disabled={saving === editing.id || address.trim().length < 8}>
              {saving === editing.id ? tr('Procurando…') : tr('Salvar')}
            </button>
          </>}>
          <label className="form-label" htmlFor="door-address">{tr('Endereço da igreja')}</label>
          <input id="door-address" className="form-input" data-autofocus autoComplete="street-address" maxLength={200}
            placeholder={tr('123 Main St, Waterbury, CT 06702')} value={address} onChange={e => setAddress(e.target.value)} />
          <p className="form-hint">{tr('Número, rua, cidade e estado. A Fourux acha a igreja no mapa.')}</p>
          {addressError && <p className="checkin-error" role="alert">{addressError}</p>}
        </Modal>
      )}

      {poster && (
        <Modal title={tr('QR da porta · {0}', poster.name)} onClose={() => setPoster(null)}
          footer={<a className="uk-button uk-button-primary" href={poster.src} download={posterFileName(poster.name)}><Icon name="download" size={18} /> {tr('Baixar imagem')}</a>}>
          <img src={poster.src} alt={tr('Cartaz com o QR da porta da {0}', poster.name)} className="door-poster" />
          <p className="muted door-poster-hint">{tr('No celular, você também pode segurar o dedo na imagem para salvar.')}</p>
        </Modal>
      )}
    </section>
  );
};

export default DoorQrCard;
