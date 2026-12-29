// "Min roll" som ark ovanpå valfri skärm. Stängs med Stäng eller Escape.
import { useEffect, useRef } from 'react';
import { useGame } from './GameContext';
import { RoleCardView } from './RoleCard';

export function RoleSheet({ onClose }: { onClose: () => void }) {
  const { t } = useGame();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal?.();
  }, []);
  return (
    <dialog ref={ref} className="sheet" aria-label={t.roleTitle} onClose={onClose} onCancel={onClose}>
      <div className="sheet__body">
        <h1 className="screen__title">{t.roleTitle}</h1>
        <RoleCardView />
      </div>
      <div className="sheet__bar">
        <button type="button" className="nm-button-secondary action-bar__secondary" onClick={onClose}>
          {t.close}
        </button>
      </div>
    </dialog>
  );
}
