import { useEffect, useRef, useState } from 'react';

/**
 * 📅 Our own date / time boxes (D-203: day/month, 24 h, `dd/MM/yyyy` when a year shows). The browser's own
 * <input type="date | datetime-local | time"> draws its value in the OS locale (11/25/2026 08:00 AM on a US Windows)
 * and no attribute changes that, so the box is plain text in our format. The 📅 button still opens the browser's
 * calendar to pick from (a hidden native input): only the popup follows the locale, never the value you see.
 */

const pad = (n: number) => String(n).padStart(2, '0');
export const fmtDateTime = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const toNative = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** "8" → 08:00 · "830" → 08:30 · "8:5" → 08:05 · "17:45" → 17:45; anything else → undefined */
export function parseTime(s: string): { h: number; m: number } | undefined {
  const x = /^(\d{1,2})(?:[:.h]?(\d{1,2}))?$/.exec(s.trim());
  if (!x) return undefined;
  const h = Number(x[1]);
  const m = Number(x[2] ?? 0);
  return h < 24 && m < 60 ? { h, m } : undefined;
}

/** "25/11/2026 08:00", "25/11 8:30" (this year), "25/11/26", "25/11/2026" (keeps `keepTime`, else 09:00) → ms */
export function parseDateTime(s: string, keepTime?: number): number | undefined {
  const x = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?(?:\s+(.+))?$/.exec(s.trim());
  if (!x) return undefined;
  const [day, month] = [Number(x[1]), Number(x[2])];
  const year = x[3] ? (x[3].length === 2 ? 2000 + Number(x[3]) : Number(x[3])) : new Date().getFullYear();
  const keep = keepTime ? new Date(keepTime) : undefined;
  const t = x[4] ? parseTime(x[4]) : { h: keep?.getHours() ?? 9, m: keep?.getMinutes() ?? 0 };
  if (!t) return undefined;
  const d = new Date(year, month - 1, day, t.h, t.m);
  return d.getDate() === day && d.getMonth() === month - 1 ? d.getTime() : undefined; // 31/02 is not a date
}

/** Date + time, `dd/MM/yyyy HH:mm`. Saves on Enter / leaving the box; a typo goes back to the last good value. */
export function DateTimeField({ value, onChange, allowEmpty, className }: { value?: number; onChange: (ms: number) => void; allowEmpty?: boolean; className?: string }) {
  const shown = value ? fmtDateTime(value) : '';
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const native = useRef<HTMLInputElement>(null);
  const commit = () => {
    if (!text.trim()) return allowEmpty && value ? onChange(0) : setText(shown);
    const ms = parseDateTime(text, value);
    if (ms === undefined) return setText(shown);
    setText(fmtDateTime(ms));
    if (ms !== value) onChange(ms);
  };
  return (
    <span className={`date-field ${className ?? ''}`}>
      <input
        type="text"
        inputMode="numeric"
        placeholder="dd/MM/yyyy HH:mm"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), commit())}
      />
      <button type="button" className="date-pick" title="Pick from a calendar" onClick={() => native.current?.showPicker?.()}>
        📅
      </button>
      <input
        ref={native}
        type="datetime-local"
        className="date-native"
        tabIndex={-1}
        aria-hidden
        value={value ? toNative(value) : ''}
        onChange={(e) => e.target.value && onChange(new Date(e.target.value).getTime())}
      />
    </span>
  );
}

/**
 * A time of day, `HH:mm` 24 h ("8" → 08:00). ↑ / ↓ = ±5 min. Saves on Enter / leaving the box (onChange only when it
 * changed; onDone either way, e.g. to close a pop-in box); Esc = onCancel.
 */
export function TimeField({ value, onChange, onDone, onCancel, disabled, autoFocus, className }: { value: string; onChange: (hhmm: string) => void; onDone?: () => void; onCancel?: () => void; disabled?: boolean; autoFocus?: boolean; className?: string }) {
  const [text, setText] = useState(value);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => void (document.activeElement !== box.current && setText(value)), [value]); // a ticking clock never overwrites what you type
  const norm = (s: string) => {
    const t = parseTime(s);
    return t && `${pad(t.h)}:${pad(t.m)}`;
  };
  const commit = (s = text) => {
    const v = norm(s);
    if (!v) setText(value);
    else {
      setText(v);
      if (v !== value) onChange(v);
    }
    onDone?.();
  };
  const step = (by: number) => {
    const t = parseTime(text) ?? parseTime(value) ?? { h: 0, m: 0 };
    const min = (((t.h * 60 + t.m + by) % 1440) + 1440) % 1440;
    setText(`${pad(Math.floor(min / 60))}:${pad(min % 60)}`);
  };
  return (
    <input
      ref={box}
      type="text"
      inputMode="numeric"
      className={`time-field ${className ?? ''}`}
      placeholder="HH:mm"
      size={5}
      disabled={disabled}
      autoFocus={autoFocus}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => commit()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.preventDefault(), commit());
        else if (e.key === 'Escape' && onCancel) (setText(value), onCancel());
        else if (e.key === 'ArrowUp') (e.preventDefault(), step(5));
        else if (e.key === 'ArrowDown') (e.preventDefault(), step(-5));
      }}
    />
  );
}
