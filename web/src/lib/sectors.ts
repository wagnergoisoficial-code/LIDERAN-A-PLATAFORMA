import { Area } from './cargos';
import { IconName } from '../components/Icon';
import { tr } from './i18n';

// Setores que postam no feed em nome do setor (a mesma lista do servidor)
export type Sector = 'lideranca' | 'secretaria' | 'vertice' | 'ester';

export const SECTORS: Record<Sector, { label: string; area: Area; icon: IconName; color: string }> = {
  lideranca: { label: tr('Liderança'), area: 'lideranca', icon: 'shield', color: '#4f46e5' },
  secretaria: { label: tr('Secretaria'), area: 'secretario', icon: 'file-text', color: '#0d9488' },
  vertice: { label: tr('Vértice'), area: 'vertice', icon: 'sparkles', color: '#e11d48' },
  ester: { label: tr('Projeto Ester'), area: 'ester', icon: 'heart', color: '#db2777' },
};

export const sectorOf = (value?: string | null) => (value && value in SECTORS ? SECTORS[value as Sector] : null);
