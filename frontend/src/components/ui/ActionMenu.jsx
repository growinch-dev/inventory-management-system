import { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { MoreVertical } from 'lucide-react';

const MENU_WIDTH = 192; // w-48
const GAP = 6;

/**
 * Row actions menu ("⋮"). The menu is drawn on top of the page (portal), so a table or
 * card with hidden overflow can never cut it off; it opens upwards when there is no
 * room below and stays inside the window.
 */
const ActionMenu = ({
  items = [],
  trigger,
  align = 'right',
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [pos, setPos] = useState(null); // { top, left, up }
  const wrapRef = useRef(null);
  const menuRef = useRef(null);

  const place = () => {
    const anchor = wrapRef.current;
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const menuH = menuRef.current?.offsetHeight || Math.min(items.length * 40 + 12, 320);
    const below = window.innerHeight - r.bottom;
    const up = below < menuH + GAP + 8 && r.top > below;
    let left = align === 'right' ? r.right - MENU_WIDTH : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - MENU_WIDTH - 8));
    const top = up ? Math.max(8, r.top - menuH - GAP) : r.bottom + GAP;
    setPos({ top, left, up });
  };

  useLayoutEffect(() => {
    if (isOpen) place();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // close on outside click, Escape, scroll or resize
  useEffect(() => {
    if (!isOpen) return undefined;
    const onDown = (e) => {
      if (wrapRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return;
      setIsOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setIsOpen(false); };
    const onMove = () => setIsOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [isOpen]);

  const handleItemClick = (item) => {
    if (item.onClick) item.onClick();
    setIsOpen(false);
  };

  const menu = isOpen && (
    <div
      ref={menuRef}
      style={{ position: 'fixed', top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: MENU_WIDTH, visibility: pos ? 'visible' : 'hidden' }}
      className={`z-[1000] max-h-80 overflow-y-auto bg-white rounded-xl shadow-lg border border-secondary-100 py-1.5 animate-scale-in ${pos?.up ? 'origin-bottom-right' : 'origin-top-right'}`}
      role="menu"
    >
      {items.map((item, index) => {
        if (item.divider) return <div key={index} className="border-t border-secondary-100 my-1.5" />;
        const Icon = item.icon;
        const baseStyles = 'w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-left font-medium transition-colors duration-150';
        const variantStyles = item.disabled
          ? 'text-secondary-300 cursor-not-allowed'
          : item.variant === 'danger'
            ? 'text-danger hover:bg-danger-light'
            : 'text-secondary-700 hover:bg-secondary-50';
        if (item.href && !item.disabled) {
          return (
            <Link key={index} to={item.href} className={`${baseStyles} ${variantStyles}`} onClick={() => setIsOpen(false)} role="menuitem">
              {Icon && <Icon size={16} className="flex-shrink-0" />}
              <span>{item.label}</span>
            </Link>
          );
        }
        return (
          <button key={index} type="button" onClick={() => handleItemClick(item)} disabled={item.disabled} className={`${baseStyles} ${variantStyles}`} role="menuitem">
            {Icon && <Icon size={16} className="flex-shrink-0" />}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div ref={wrapRef} className={`relative inline-block ${className}`}>
      {trigger ? (
        <div onClick={() => setIsOpen(!isOpen)}>{trigger}</div>
      ) : (
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="p-2 text-secondary-400 hover:text-secondary-600 hover:bg-secondary-100 rounded-lg transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          aria-label="Open actions menu"
          aria-expanded={isOpen}
          aria-haspopup="true"
        >
          <MoreVertical size={18} />
        </button>
      )}
      {menu && createPortal(menu, document.body)}
    </div>
  );
};

export default ActionMenu;
