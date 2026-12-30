// Scenen där märkena ligger på fotot. Ett finger drar det valda märket, två fingrar (nyp) skalar och vrider.
// Pekarna fångas på scenen så att det andra fingret får landa utanför märket. Scenen är stående 3:4; i
// kameraläget ligger videon och huvudramen under märkena (`children`), annars det tagna fotot.
import { useRef, type PointerEvent, type ReactNode } from 'react';
import { hairFirst, isHairId } from '../../theme/hair';
import { stickerFallbackUrl, stickerUrl } from '../../theme/stickers';
import { drag, pinch, replacePlaced, type Placed, type Point } from './selfie-geometry';

interface Gesture {
  start: Placed;
  pts: Map<number, Point>;
}

interface SelfieStageProps {
  /** Fotot; saknas det visas `children` (kameran med huvudramen). */
  photo: string | null;
  children?: ReactNode;
  placed: readonly Placed[];
  selected: string | null;
  fresh: string | null;
  /** Märken som glider till sitt autojusterade läge (~250 ms). */
  gliding?: readonly string[];
  onSelect: (key: string | null) => void;
  onChange: (next: Placed[]) => void;
}

const pointOf = (e: PointerEvent): Point => ({ x: e.clientX, y: e.clientY });

export function SelfieStage({ photo, children, placed, selected, fresh, gliding = [], onSelect, onChange }: SelfieStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);

  const restart = (base: Placed | null) => {
    gesture.current = base ? { start: base, pts: new Map(pointers.current) } : null;
  };

  const down = (e: PointerEvent<HTMLDivElement>) => {
    const hit = (e.target as HTMLElement).closest<HTMLElement>('[data-key]')?.dataset.key ?? null;
    const first = pointers.current.size === 0;
    if (first && hit) onSelect(hit);
    // Första fingret väljer märket; nästa finger fortsätter samma gest med märkets nuvarande läge. Landar
    // fingrarna bredvid märket gäller gesten det valda märket, så att ett litet märke går att nypa större.
    const key = first ? (hit ?? selected) : (gesture.current?.start.key ?? null);
    const target = key ? placed.find((p) => p.key === key) : undefined;
    if (!target) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, pointOf(e));
    restart(target);
  };

  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, pointOf(e));
    const size = { w: stageRef.current?.clientWidth || 1, h: stageRef.current?.clientHeight || 1 };
    const g = gesture.current;
    const ids = [...g.pts.keys()].filter((id) => pointers.current.has(id));
    let next: Placed;
    if (ids.length >= 2) {
      const [a, b] = ids as [number, number];
      next = pinch(g.start, g.pts.get(a) as Point, g.pts.get(b) as Point, pointers.current.get(a) as Point, pointers.current.get(b) as Point, size);
    } else if (ids.length === 1) {
      const [a] = ids as [number];
      next = drag(g.start, g.pts.get(a) as Point, pointers.current.get(a) as Point, size);
    } else return;
    onChange(replacePlaced(placed, next));
  };

  const up = (e: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const key = gesture.current?.start.key;
    restart(pointers.current.size > 0 ? (placed.find((p) => p.key === key) ?? null) : null);
  };

  return (
    <div
      ref={stageRef}
      className={`selfie-stage ${photo ? 'selfie-stage--photo' : 'selfie-stage--camera'}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {photo ? <img className="selfie-stage__photo" src={photo} alt="" draggable={false} /> : children}
      {/* Lagerordning: foto → frisyr → kännetecken, så att hattar ligger ovanpå håret. */}
      {hairFirst(placed).map((p) => (
        <img
          key={p.key}
          data-key={p.key}
          className={`selfie-stage__sticker${isHairId(p.id) ? ' selfie-stage__sticker--hair' : ''}${p.key === selected ? ' is-selected' : ''}${p.key === fresh ? ' is-fresh' : ''}${gliding.includes(p.key) ? ' is-gliding' : ''}`}
          src={stickerUrl(p.id)}
          alt=""
          draggable={false}
          style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${p.w * 100}%`, transform: `translate(-50%, -50%) rotate(${p.rot}deg)${p.flip ? ' scaleX(-1)' : ''}` }}
          onError={(e) => {
            const fb = stickerFallbackUrl(p.id);
            if (fb && !e.currentTarget.src.endsWith('.svg')) e.currentTarget.src = fb;
          }}
        />
      ))}
    </div>
  );
}
