// ⚙ Settings (D-197, D-206, D-207): one small object, stored in state.json, sent with every snapshot, changed on the ⚙ page.

export type ModelName = 'haiku' | 'sonnet' | 'opus';
export type ThemeName = 'dark' | 'light' | 'system' | 'pink' | 'blue';
export const THEMES: ThemeName[] = ['dark', 'light', 'system', 'pink', 'blue'];
export const MODELS: ModelName[] = ['haiku', 'sonnet', 'opus'];

/** 🎐 one nap time, every day, local clock */
/** id: only so the ⚙ rows keep their identity while you edit (React keys), never shown */
export interface Nap { id: string; from: string; to: string }
export const napId = () => Math.random().toString(36).slice(2, 10);
/** 🎐 a nap's wrap-up share (D-862): its first quarter is for wrapping up (a pause then still counts as calling it a
 *  day); "going through" a nap = no work in the rest. One number on purpose, no setting */
export const NAP_WRAP_UP = 1 / 4;

export interface Settings {
  /** 🎨 (D-214): 🌑 dark · ☀️ light · 🖥 system (dark / light, following Windows) · 🌸 pink · 🌌 blue */
  theme: ThemeName;
  /** 👽 Lazer may load your MCP servers (D-197: off by default). Moma never does. */
  lazerMcp: boolean;
  /** 🌶️ how hard Moma, the crew and Lazer roast (D-201): 1 friendly · 2 spicy · 3 no mercy */
  spice: 1 | 2 | 3;
  /** 🕗 your work days, 0 = Sunday … 6 = Saturday, any mix (D-202) */
  workDays: number[];
  /** 🕗 work hours, whole hours 0–24, start < end */
  workStart: number;
  workEnd: number;
  /** 🔔 forgotten-click alarm: a session waits this long… and it rings at most this often (D-206) */
  alarmAfterMin: number;
  alarmEveryMin: number;
  /** 💧 every N min · 🧘 after N min (D-206; on/off is the existing wellness switch) */
  waterMin: number;
  stretchMin: number;
  /** 💧 / 🧘 each on its own checkbox (D-652; was one switch for both: state.wellness.off) */
  waterOn: boolean;
  stretchOn: boolean;
  /** 💟 work minutes per break minute · max minutes per ticket · bank size (D-206) */
  breakRatio: number;
  ticketMax: number;
  bankMax: number;
  /** 🛸 the crew (4 scoring minds + heckle) and Moma herself (debate rulings, recaps, drafts) (D-207) */
  crewModel: ModelName;
  momaModel: ModelName;
  /** 🪬 Retrox's model: yours to pick, Opus only the default (D-507, D-539) */
  retroxModel: ModelName;
  /** 🪵 👽 Lazer logs his work into the "Working on" item by himself, without asking (D-723, D-726: on by default) */
  lazerAutoLog: boolean;
  /** 🕯️ the day bar on the header's bottom edge; ⚙ only, no header switch (user, 2026-11-29) */
  dayBarOn: boolean;
  /** 🎐 nap time: official breaks inside the day ('HH:MM' from < to), any number, never checked against work hours (user, 2026-11-30) */
  naps: Nap[];
  /** 🎐 the nap card shows from this many minutes before a nap until it ends (never off: it's meant to nag, user 2026-11-30) */
  napWarnMin: number;
  /** 🧪 the fresh agent that answers a profile's checks before ♾️ Write: its own choice, Haiku by default (D-691) */
  checkerModel: ModelName;
  /** 📝 ♾️ Redox's pending notes nobody folded in are deleted after this many months (D-687) */
  redoxNotesMonths: number;
  /** 🌗 the pond's sunrise / sunset, in hours (6.5 = 6:30) (D-206) */
  sunrise: number;
  sunset: number;
  /** 🐢 a todo task gets the "put off" chip after this many days; 0 = no chip (D-211) */
  dragDays: number;
  /** 📚 Moma may suggest one learning task a day from your 🧠 list (D-276) */
  learning: boolean;
  /** 🙈 hide the 🧠 blind spots: kept and used, never shown or said out loud; no 📚 ideas (D-291) */
  hideBlindSpots: boolean;
  /** 💤 bedtime reminder: on / off · 'HH:MM' · ☑️ let running Claude work finish first (D-307…D-309) */
  bedtimeOn: boolean;
  bedtime: string;
  bedtimeWait: boolean;
  /** 🤹🏻‍♂️ more open sessions than this → a nudge (D-455, D-552) */
  openMax: number;
  /** 🤹🏻‍♂️ / 🚧 each nudge can be switched off on ⚙ (D-654) */
  openMaxOn: boolean;
  blockerCheckOn: boolean;
  /** 🕰️ the audit log keeps this many months (D-553) */
  auditMonths: number;
  /** 🚧 a manual blocker you answered "Not yet" asks again after this many hours (D-614) */
  blockerEveryHours: number;
  /** ⛽ at this % of the 5-hour / weekly Claude limit, offer to turn 🛸 Moma off (D-635) */
  limitWarn5h: number;
  limitWarnWeek: number;
  /** 👋 while ⚙ Start with Windows is on: the icon next to the clock · the hello notification at sign-in (D-1140) */
  trayIcon: boolean;
  helloNote: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  lazerMcp: false,
  spice: 3,
  workDays: [1, 2, 3, 4, 5],
  workStart: 8,
  workEnd: 18,
  alarmAfterMin: 10,
  alarmEveryMin: 10,
  waterMin: 30,
  stretchMin: 60,
  waterOn: true,
  stretchOn: true,
  breakRatio: 10, // half the break reward of the old 5 (D-886)
  ticketMax: 20,
  bankMax: 60,
  crewModel: 'haiku',
  momaModel: 'sonnet',
  retroxModel: 'opus',
  lazerAutoLog: true,
  dayBarOn: true,
  naps: [{ id: 'lunch', from: '12:00', to: '13:00' }],
  napWarnMin: 30,
  checkerModel: 'haiku',
  redoxNotesMonths: 3,
  sunrise: 6,
  sunset: 18.5,
  dragDays: 3,
  learning: true,
  hideBlindSpots: false,
  bedtimeOn: true,
  bedtime: '22:00',
  bedtimeWait: true, // D-309: the box starts ticked
  openMax: 5,
  openMaxOn: true,
  blockerCheckOn: true,
  auditMonths: 3,
  blockerEveryHours: 6,
  limitWarn5h: 90,
  limitWarnWeek: 95,
  trayIcon: true,
  helloNote: true,
};

/**
 * ⟲ which settings each ⚙ section resets (D-662). 🕶️ lenses + tags and 🫧 loose ends hold your data, not settings: no ⟲
 * there (D-663). `moma` also resets her switches kept outside `Settings` (auto, budget, 🤐 mutes). retroxModel lives on
 * the 🪬 tab, so only [⟲ Reset default] resets it; same for trayIcon + helloNote (their section's main switch is Windows' own).
 */
export const SECTION_KEYS: Record<string, (keyof Settings)[]> = {
  theme: ['theme'],
  moma: ['crewModel', 'momaModel', 'limitWarn5h', 'limitWarnWeek'],
  spice: ['spice'],
  work: ['workDays', 'workStart', 'workEnd', 'dayBarOn', 'naps', 'napWarnMin'],
  breaks: ['breakRatio', 'ticketMax', 'bankMax'],
  reminders: ['waterOn', 'waterMin', 'stretchOn', 'stretchMin', 'openMaxOn', 'openMax', 'blockerCheckOn', 'blockerEveryHours', 'bedtimeOn', 'bedtime', 'bedtimeWait'],
  spots: ['learning', 'hideBlindSpots'],
  alarm: ['alarmAfterMin', 'alarmEveryMin'],
  putoff: ['dragDays'],
  pond: ['sunrise', 'sunset'],
  audit: ['auditMonths'],
  redox: ['checkerModel', 'redoxNotesMonths'],
  lazer: ['lazerAutoLog', 'lazerMcp'],
};
/** 🛸 Moma's switches that sit on ⚙ but live in her own state */
export const MOMA_DEFAULTS = { auto: true, dailyBudgetUsd: 0.5, muted: [] as string[] };

/** 'H:MM' / 'HH:MM', 00:00–23:59 → 'HH:MM'; anything else → undefined */
export function cleanHhmm(v: unknown): string | undefined {
  const m = typeof v === 'string' ? v.trim().match(/^(\d{1,2}):(\d{2})$/) : null;
  return m && +m[1] < 24 && +m[2] < 60 ? `${m[1].padStart(2, '0')}:${m[2]}` : undefined;
}

/** 🎐 keeps every row with two real times, at most 12. An end before its start is kept as you typed it (it just never
 *  runs): the ⚙ page never changes one box because of another. Never sorted here: rows move only when ⚙ is opened again */
function cleanNaps(list: unknown[]): Nap[] {
  const out: Nap[] = [];
  for (const n of list) {
    const x = (n && typeof n === 'object' ? n : {}) as Record<string, unknown>;
    const from = cleanHhmm(x.from), to = cleanHhmm(x.to);
    if (from && to) out.push({ id: typeof x.id === 'string' && x.id ? x.id.slice(0, 20) : napId(), from, to });
  }
  return out.slice(0, 12);
}

/** Bad input → keeps what was there. Returns a complete, valid object. */
export function cleanSettings(raw: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Settings, unknown>>;
  const int = (v: unknown, d: number, lo: number, hi: number) => (Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : d);
  const half = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isInteger(v * 2) && v >= lo && v <= hi ? v : d); // whole or half hours
  let workStart = int(r.workStart, base.workStart, 0, 24);
  let workEnd = int(r.workEnd, base.workEnd, 0, 24);
  if (workStart >= workEnd) [workStart, workEnd] = [base.workStart, base.workEnd];
  let sunrise = half(r.sunrise, base.sunrise, 3, 11);
  let sunset = half(r.sunset, base.sunset, 14, 23);
  if (sunrise >= sunset) [sunrise, sunset] = [base.sunrise, base.sunset];
  const days = Array.isArray(r.workDays) ? [...new Set(r.workDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) as number[])].sort() : base.workDays;
  const model = (v: unknown, d: ModelName) => (MODELS.includes(v as ModelName) ? (v as ModelName) : d);
  return {
    theme: THEMES.includes(r.theme as ThemeName) ? (r.theme as ThemeName) : base.theme,
    lazerMcp: typeof r.lazerMcp === 'boolean' ? r.lazerMcp : base.lazerMcp,
    spice: r.spice === 1 || r.spice === 2 || r.spice === 3 ? r.spice : base.spice,
    workDays: days.length ? days : base.workDays, // at least one work day, or nothing would ever count
    workStart,
    workEnd,
    alarmAfterMin: int(r.alarmAfterMin, base.alarmAfterMin, 1, 120),
    alarmEveryMin: int(r.alarmEveryMin, base.alarmEveryMin, 1, 240),
    waterMin: int(r.waterMin, base.waterMin, 10, 480),
    stretchMin: int(r.stretchMin, base.stretchMin, 10, 480),
    waterOn: typeof r.waterOn === 'boolean' ? r.waterOn : base.waterOn,
    stretchOn: typeof r.stretchOn === 'boolean' ? r.stretchOn : base.stretchOn,
    breakRatio: int(r.breakRatio, base.breakRatio, 2, 20),
    ticketMax: int(r.ticketMax, base.ticketMax, 5, 120),
    bankMax: int(r.bankMax, base.bankMax, 5, 480),
    crewModel: model(r.crewModel, base.crewModel),
    momaModel: model(r.momaModel, base.momaModel),
    retroxModel: model(r.retroxModel, base.retroxModel),
    lazerAutoLog: typeof r.lazerAutoLog === 'boolean' ? r.lazerAutoLog : base.lazerAutoLog,
    dayBarOn: typeof r.dayBarOn === 'boolean' ? r.dayBarOn : base.dayBarOn,
    naps: Array.isArray(r.naps) ? cleanNaps(r.naps) : base.naps,
    napWarnMin: int(r.napWarnMin, base.napWarnMin, 1, 240),
    checkerModel: model(r.checkerModel, base.checkerModel),
    redoxNotesMonths: int(r.redoxNotesMonths, base.redoxNotesMonths, 1, 36),
    sunrise,
    sunset,
    dragDays: int(r.dragDays, base.dragDays, 0, 60),
    learning: typeof r.learning === "boolean" ? r.learning : base.learning,
    hideBlindSpots: typeof r.hideBlindSpots === 'boolean' ? r.hideBlindSpots : base.hideBlindSpots,
    bedtimeOn: typeof r.bedtimeOn === 'boolean' ? r.bedtimeOn : base.bedtimeOn,
    bedtime: cleanHhmm(r.bedtime) ?? base.bedtime,
    bedtimeWait: typeof r.bedtimeWait === 'boolean' ? r.bedtimeWait : base.bedtimeWait,
    openMax: int(r.openMax, base.openMax, 1, 50),
    openMaxOn: typeof r.openMaxOn === 'boolean' ? r.openMaxOn : base.openMaxOn,
    blockerCheckOn: typeof r.blockerCheckOn === 'boolean' ? r.blockerCheckOn : base.blockerCheckOn,
    auditMonths: int(r.auditMonths, base.auditMonths, 1, 60),
    blockerEveryHours: int(r.blockerEveryHours, base.blockerEveryHours, 1, 168),
    limitWarn5h: int(r.limitWarn5h, base.limitWarn5h, 50, 100),
    limitWarnWeek: int(r.limitWarnWeek, base.limitWarnWeek, 50, 100),
    trayIcon: typeof r.trayIcon === 'boolean' ? r.trayIcon : base.trayIcon,
    helloNote: typeof r.helloNote === 'boolean' ? r.helloNote : base.helloNote,
  };
}

// ---- the live copy: server and page keep it in step with the settings (applySettings on load / change / snapshot) ----
export const work = { days: [...DEFAULT_SETTINGS.workDays], start: DEFAULT_SETTINGS.workStart, end: DEFAULT_SETTINGS.workEnd };
/** everything else plain code reads without being handed the settings (alarm, pond sky, 🐢 chip…) */
export const live: Settings = { ...DEFAULT_SETTINGS };
export function applySettings(s: Settings): void {
  Object.assign(live, s);
  work.days = [...s.workDays];
  work.start = s.workStart;
  work.end = s.workEnd;
}
export const isWorkDay = (d: Date) => work.days.includes(d.getDay());

// ⛱️ days off (D-296, D-298): kept in step like `work` (server: on load + change; page: from each snapshot)
let daysOff = new Set<string>();
export function setDaysOffLive(list: string[]): void {
  daysOff = new Set(list);
}
export const dayKeyOf = (d: Date) => d.toLocaleDateString('en-CA'); // YYYY-MM-DD, local
export const isDayOff = (d: Date) => daysOff.has(dayKeyOf(d));
/**
 * A day you work: one of ⚙ your work days AND not a day off. Work time, slack, start-by and the 🐉 streak use this
 * (D-297, D-298); typed dates and 🔁 repeats don't: they ignore days off on purpose (D-393).
 */
export const isOnDuty = (d: Date) => isWorkDay(d) && !isDayOff(d);

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const h2 = (h: number) => `${String(h).padStart(2, '0')}`;
/** "Mon–Fri 08–18", "Mon, Wed, Fri 09–17" — for prompts and labels */
export function workText(): string {
  const d = [...work.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)); // Monday first
  const run = d.length > 2 && d.every((x, i) => i === 0 || (x + 6) % 7 === ((d[i - 1] + 6) % 7) + 1);
  return `${run ? `${DAY[d[0]]}–${DAY[d.at(-1)!]}` : d.map((x) => DAY[x]).join(', ')} ${h2(work.start)}–${h2(work.end)}`;
}
