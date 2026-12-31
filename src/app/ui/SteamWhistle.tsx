// Ångbåtsvisslan (punkt 3): en mässingsvissla med ångpuffar, ren dekor bredvid texten som säger samma sak.
// Puffarna stiger en gång när signalen visas (ingen loop, stilguiden 6); av vid prefers-reduced-motion.
export function SteamWhistle({ size = 40 }: { size?: number }) {
  return (
    <svg className="steam-whistle" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <g className="steam-whistle__puffs" fill="var(--nm-illu-ivory)">
        <circle className="steam-whistle__puff steam-whistle__puff--1" cx="24" cy="13" r="4" />
        <circle className="steam-whistle__puff steam-whistle__puff--2" cx="18" cy="8" r="3.2" />
        <circle className="steam-whistle__puff steam-whistle__puff--3" cx="30" cy="6" r="3.6" />
      </g>
      <g stroke="var(--nm-illu-ink)" strokeWidth="1.6" strokeLinejoin="round">
        <rect x="19" y="18" width="10" height="16" rx="1.5" fill="var(--nm-illu-gold)" />
        <path d="M17 18 H31 L29 15 H19 Z" fill="var(--nm-illu-gold)" />
        <path d="M21 34 H27 V40 H21 Z" fill="var(--nm-illu-brown)" />
        <path d="M14 40 H34 V43 H14 Z" fill="var(--nm-illu-brown)" />
      </g>
      <g stroke="var(--nm-deco-line)" strokeWidth="1.2">
        <path d="M19 23 H29" />
        <path d="M19 28 H29" />
      </g>
    </svg>
  );
}
