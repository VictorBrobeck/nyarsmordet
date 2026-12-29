// Art déco-solfjäder i mässing bakom titeln. Ren dekor: aldrig klickbar, aldrig bakom löptext.
const RAYS = 11;

export function DecoFan() {
  const rays = Array.from({ length: RAYS }, (_, i) => {
    const angle = Math.PI * (i / (RAYS - 1));
    return { x: 160 - Math.cos(angle) * 150, y: 160 - Math.sin(angle) * 150 };
  });
  return (
    <svg className="deco-fan" viewBox="0 0 320 170" aria-hidden="true" focusable="false">
      <g fill="none" stroke="var(--nm-deco-line)" strokeWidth="1.5">
        {rays.map((r) => (
          <line key={`${r.x.toFixed(1)}-${r.y.toFixed(1)}`} x1="160" y1="160" x2={r.x} y2={r.y} />
        ))}
        <path d="M10 160 A150 150 0 0 1 310 160" />
        <path d="M45 160 A115 115 0 0 1 275 160" />
        <path d="M80 160 A80 80 0 0 1 240 160" />
        <path d="M0 166 H320" />
      </g>
    </svg>
  );
}
