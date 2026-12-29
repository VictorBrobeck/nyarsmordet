// Bekräftelse som ark: en fråga, en säker handling (guld) och en som går vidare ändå.
import { useEffect, useRef } from 'react';

interface ConfirmSheetProps {
  question: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmSheet({ question, confirmLabel, cancelLabel, onConfirm, onCancel }: ConfirmSheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal?.();
  }, []);
  return (
    <dialog ref={ref} className="sheet sheet--confirm" aria-label={question} onClose={onCancel} onCancel={onCancel}>
      <div className="sheet__body">
        <p className="confirm__question">{question}</p>
      </div>
      <div className="sheet__bar confirm__bar">
        <button type="button" className="nm-button-secondary action-bar__secondary" onClick={onConfirm}>
          {confirmLabel}
        </button>
        <button type="button" className="nm-button-primary action-bar__primary" onClick={onCancel}>
          {cancelLabel}
        </button>
      </div>
    </dialog>
  );
}
