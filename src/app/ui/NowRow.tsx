// "Vad du ska göra nu": alltid överst på varje skärm. Fel visas här i klarspråk.
interface NowRowProps {
  label: string;
  text: string;
  isError?: boolean;
}

export function NowRow({ label, text, isError = false }: NowRowProps) {
  return (
    <p className={`now-row${isError ? ' now-row--error' : ''}`} role="status" aria-live="polite">
      <span className="now-row__label">{label}</span>
      <span>{text}</span>
    </p>
  );
}
