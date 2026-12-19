import { useEffect, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../services/api';
import Icon from './Icon';
import Modal from './Modal';
import { LOCATION_DENIED, doorPoster, doorUrl, posterFileName, whereAmI } from '../lib/doorQr';

interface DoorQr { id: string; name: string; key: string; located: boolean; locationSetAt?: string | null }

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

/** Painel de presença: o QR fixo da porta de cada igreja e o local onde ele vale. */
const DoorQrCard = () => {
  const [doors, setDoors] = useState<DoorQr[] | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [poster, setPoster] = useState<{ name: string; src: string } | null>(null);

  useEffect(() => {
    api.getDoorQrs().then(res => setDoors(res.data || [])).catch(() => setDoors([]));
  }, []);

  if (!doors || doors.length === 0) return null;

  const saveHere = async (door: DoorQr) => {
    if (!confirm(`Você está dentro da ${door.name} agora?\n\nO QR da porta só vai funcionar perto deste lugar.`)) return;
    setSaving(door.id);
    try {
      const here = await whereAmI();
      const res = await api.saveDoorLocation(door.id, here);
      setDoors(list => (list || []).map(d => (d.id === door.id ? res.data : d)));
      notify(`Local da ${door.name} salvo. O QR da porta já funciona.`, 'success');
    } catch (err: any) {
      notify(err.message === 'DENIED' ? LOCATION_DENIED : err.message || 'Não foi possível salvar o local');
    } finally {
      setSaving(null);
    }
  };

  const openPoster = async (door: DoorQr) => {
    try {
      setPoster({ name: door.name, src: await doorPoster(door.name, doorUrl(door.id, door.key)) });
    } catch {
      notify('Não foi possível montar o QR');
    }
  };

  return (
    <section className="card door-card" aria-labelledby="door-title">
      <h2 id="door-title" className="door-title"><Icon name="qr" size={20} /> QR da porta</h2>
      <p className="muted door-hint">Imprima e cole na porta de cada igreja. A presença só vale com o celular dentro da igreja.</p>
      <ul className="door-list">
        {doors.map(door => (
          <li key={door.id} className="door-row">
            <span className="door-name">
              <strong>{door.name}</strong>
              {door.located
                ? <span className="door-ok"><Icon name="check" size={14} /> Local salvo{door.locationSetAt ? ` em ${new Date(door.locationSetAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}` : ''}</span>
                : <span className="door-warn"><Icon name="warning" size={14} /> Falta salvar o local: sem ele, o QR não funciona</span>}
            </span>
            <span className="door-actions">
              <button type="button" className={`uk-button uk-button-small ${door.located ? 'uk-button-default' : 'uk-button-primary'}`}
                onClick={() => saveHere(door)} disabled={saving === door.id}>
                <Icon name="location" size={16} /> {saving === door.id ? 'Salvando…' : door.located ? 'Salvar de novo' : 'Salvar o local'}
              </button>
              <button type="button" className="uk-button uk-button-small uk-button-default" onClick={() => openPoster(door)}>
                <Icon name="download" size={16} /> QR para imprimir
              </button>
            </span>
          </li>
        ))}
      </ul>

      {poster && (
        <Modal title={`QR da porta · ${poster.name}`} onClose={() => setPoster(null)}
          footer={<a className="uk-button uk-button-primary" href={poster.src} download={posterFileName(poster.name)}><Icon name="download" size={18} /> Baixar imagem</a>}>
          <img src={poster.src} alt={`Cartaz com o QR da porta da ${poster.name}`} className="door-poster" />
          <p className="muted door-poster-hint">No celular, você também pode segurar o dedo na imagem para salvar.</p>
        </Modal>
      )}
    </section>
  );
};

export default DoorQrCard;
