// Filter på rum och tid. Påverkar bara den egna vyn, inte gruppens ordning.
import { useId } from 'react';
import { clockOf, filterSlots, roomName, type TimelineFilter as Filter } from './format';
import { useGame } from './GameContext';

export function TimelineFilter({ value, onChange }: { value: Filter; onChange: (f: Filter) => void }) {
  const { t, lang, idx } = useGame();
  const roomId = useId();
  const timeId = useId();
  const slots = filterSlots(idx);
  return (
    <div className="filter">
      <label htmlFor={roomId} className="filter__label">
        {t.filterRoom}
      </label>
      <select id={roomId} className="field filter__select" value={value.room ?? ''} onChange={(e) => onChange({ ...value, room: e.target.value || null })}>
        <option value="">{t.allRooms}</option>
        {idx.roomIds.map((r) => (
          <option key={r} value={r}>
            {roomName(idx, r, lang)}
          </option>
        ))}
      </select>
      <label htmlFor={timeId} className="filter__label">
        {t.filterTime}
      </label>
      <select
        id={timeId}
        className="field filter__select"
        value={value.slot ? String(value.slot.from) : ''}
        onChange={(e) => onChange({ ...value, slot: slots.find((s) => String(s.from) === e.target.value) ?? null })}
      >
        <option value="">{t.allTimes}</option>
        {slots.map((s) => (
          <option key={s.from} value={s.from}>
            {clockOf(idx, s.from)}–{clockOf(idx, s.to)}
          </option>
        ))}
      </select>
    </div>
  );
}
