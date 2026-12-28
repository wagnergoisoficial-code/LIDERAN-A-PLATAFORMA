import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon, { IconName } from './Icon';
import { tr } from '../lib/i18n';

export interface MenuAction {
  label: string;
  icon?: IconName;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

// Fecha um menu ou painel ao clicar fora e com Esc (antes de qualquer diálogo por trás)
export const useDismiss = (open: boolean, close: () => void, refs: React.RefObject<HTMLElement | null>[]) => {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (!refs.some(r => r.current?.contains(e.target as Node))) closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      closeRef.current();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
};

// Setas e Home/End entre as opções de um menu
export const moveFocus = (e: React.KeyboardEvent, container: HTMLElement | null) => {
  if (!container || !['ArrowDown', 'ArrowUp', tr('Home'), tr('End')].includes(e.key)) return;
  const items = Array.from(container.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])'));
  if (!items.length) return;
  e.preventDefault();
  const index = items.indexOf(document.activeElement as HTMLElement);
  const next = e.key === 'Home' ? 0
    : e.key === 'End' ? items.length - 1
    : e.key === 'ArrowDown' ? (index + 1) % items.length
    : (index - 1 + items.length) % items.length;
  items[next].focus();
};

/** Menu "mais opções" (⋯) de uma publicação, pedido ou evento; com buttonLabel, um botão com texto
 *  (ex.: "Gerir"). Sem ações, não aparece. */
const SHEET_QUERY = '(max-width: 640px)';
const useNarrow = (enabled: boolean) => {
  const [narrow, setNarrow] = useState(() => enabled && typeof window !== 'undefined' && !!window.matchMedia?.(SHEET_QUERY).matches);
  useEffect(() => {
    if (!enabled || !window.matchMedia) return;
    const list = window.matchMedia(SHEET_QUERY);
    const sync = () => setNarrow(list.matches);
    sync();
    list.addEventListener?.('change', sync);
    return () => list.removeEventListener?.('change', sync);
  }, [enabled]);
  return enabled && narrow;
};

/** sheetOnMobile: no celular o menu abre como painel em baixo, desenhado direto no body (fora de tabelas
 *  com rolagem, que no iPhone escondem o menu). heading: nome mostrado no topo desse painel. */
const MoreMenu: React.FC<{ actions: MenuAction[]; label?: string; buttonLabel?: string; heading?: string; sheetOnMobile?: boolean }> = ({ actions, label = tr('Mais opções'), buttonLabel, heading, sheetOnMobile = false }) => {
  const [open, setOpen] = useState(false);
  const sheet = useNarrow(sheetOnMobile);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  useDismiss(open, () => close(), [button, menu]);

  useEffect(() => {
    if (open && !sheet) menu.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus();
  }, [open, sheet]);

  if (!actions.length) return null;

  const items = actions.map(action => (
    <button key={action.label} type="button" role="menuitem" disabled={action.disabled}
      className={`menu-item${action.danger ? ' is-danger' : ''}`}
      onClick={() => { close(!sheet); action.onSelect(); }}>
      {action.icon && <Icon name={action.icon} size={18} />}
      {action.label}
    </button>
  ));

  return (
    <div className="menu-wrap">
      {buttonLabel ? (
        <button ref={button} type="button" className="uk-button uk-button-default uk-button-small" aria-label={label}
          aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(v => !v)}>
          {buttonLabel} <Icon name="chevron-down" size={16} />
        </button>
      ) : (
        <button ref={button} type="button" className="action-btn" aria-label={label} title={label}
          aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(v => !v)}>
          <Icon name="more" />
        </button>
      )}
      {open && !sheet && (
        <div ref={menu} className="menu is-end scale-in" role="menu" aria-label={label}
          onKeyDown={e => { moveFocus(e, menu.current); if (e.key === 'Tab') close(false); }}>
          {items}
        </div>
      )}
      {open && sheet && createPortal(
        <div ref={menu} className="menu-sheet-layer">
          <div className="menu-sheet-backdrop" onClick={() => close(false)} />
          <div className="menu is-sheet scale-in" role="menu" aria-label={label}
            onKeyDown={e => { moveFocus(e, menu.current); if (e.key === 'Tab') close(false); }}>
            {heading && <div className="menu-head"><span className="menu-head-name">{heading}</span></div>}
            {items}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
};

export default MoreMenu;
