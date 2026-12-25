import { useEffect, useState } from 'react';
import { DEFAULT_SETTINGS, MODELS, napId, THEMES, type ModelName, type Settings, type ThemeName } from '../shared/settings.ts';
import { applyTheme } from './theme.ts';
import type { Snapshot } from '../shared/types.ts';
import { glideTo, outlineDark, post } from './bits.tsx';
import { TimeField } from './DateField.tsx';
import { go, href } from './router.ts';
import { NavLink } from './NavLink.tsx';
import { LensSettings, TagPicker } from './Tags.tsx';
import { BlindSpotsSettings } from './BlindSpots.tsx';
import { MuteButton } from './Quorum.tsx';
import { LooseIgnored } from './Loose.tsx';
import { DangerZone, SectionReset } from './Danger.tsx';
import { AboutMeSettings } from './AboutMe.tsx';
import { DevicesSettings } from './Devices.tsx';
import { StartupSettings } from './Startup.tsx';
import { VscodeSettings } from './VscodeSettings.tsx';
import { MINDS, type MindName } from '../shared/types.ts';

// ⚙ Settings (D-197, D-206…D-211): its own page, opened from the ⚙ button next to ❔ (like 📖 Guide). Every change saves at once.

const DAYS: [number, string][] = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']];
const HOURS = Array.from({ length: 25 }, (_, h) => h);
const SPICE: [1 | 2 | 3, string, string][] = [
  [1, '🌶️', 'Friendly: light, warm wit'],
  [2, '🌶️🌶️', 'Spicy: sarcasm and playful roasts'],
  [3, '🌶️🌶️🌶️', 'No mercy: savage roasts, dark humour'],
];
const THEME_LABEL: Record<ThemeName, string> = { dark: '🌑 Dark', light: '☀️ Light', system: '🖥 System', pink: '🌸 Pastel pink', blue: '🌌 Dark blue' };

/** A tiny piece of the page, painted in that theme (its own data-theme), so you see it before you pick it. */
function Mini({ theme }: { theme: Exclude<ThemeName, 'system'> }) {
  return (
    <span className="mini" data-theme={theme}>
      <span className="mini-row">
        <b>Aa</b>
        <span className="mini-btn">⏎ Jump</span>
      </span>
      <span className="mini-dots">
        {['--err-strong', '--ok-strong', '--warn-strong', '--accent', '--info'].map((v) => (
          <i key={v} style={{ background: `var(${v})` }} />
        ))}
      </span>
      <span className="mini-muted">quiet text</span>
    </span>
  );
}

const MODEL_LABEL: Record<ModelName, string> = { haiku: 'Haiku · fast, cheap', sonnet: 'Sonnet · sharper', opus: 'Opus · sharpest, priciest' };
const hhmm = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${h % 1 ? '30' : '00'}`;
const halfHours = (from: number, to: number) => Array.from({ length: (to - from) * 2 + 1 }, (_, i) => from + i / 2);

/** A whole number: saves on Enter or when you leave the box; out of range → back to the saved value. */
/** a number box; whole numbers unless a `step` is given (💲 budget takes cents) */
function Num({ value, min, max, onSave, unit, step, disabled }: { value: number; min: number; max: number; onSave: (n: number) => void; unit: string; step?: number; disabled?: boolean }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = Number(text);
    if (text.trim() !== '' && Number.isFinite(n) && (step || Number.isInteger(n)) && n >= min && n <= max && n !== value) onSave(n);
    else setText(String(value));
  };
  return (
    <span className="settings-num">
      <input type="number" min={min} max={max} step={step} disabled={disabled} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      <span className="muted small">{unit}</span>
    </span>
  );
}

/** the ⚙ page's sections: /settings/<id> opens right there (D-220) */
export const SETTINGS_SECTIONS: [string, string][] = [["theme","🎨 Theme"],["lenses","🕶️ Lenses + tags"],["about","🪪 About me"],["spice","🌶️ Spice"],["work","🕗 Work days + hours"],["reminders","💧 🧘 💤 🎗️ Reminders"],["breaks","💟 Breaks"],["putoff","🐢 Put off"],["alarm","🔔 Forgotten-click alarm"],["devices","📱 Devices"],["startup","🖥️ Start with Windows"],["vscode","🧩 VS Code"],["loose","🫧 Loose ends"],["spots","🧠 Blind spots + 📚 learning"],["moma","🛸 Moma + her crew"],["lazer","👽 Lazer"],["redox","🪬 Retrox + ♾️ Redox"],["audit","🕰️ Audit"],["pond","🌗 Pond sky"],["danger","🧨 Danger zone"]];

const label = (id: string) => SETTINGS_SECTIONS.find(([x]) => x === id)?.[1] ?? id;

export function SettingsPage({ snap, section }: { snap: Snapshot; section?: string }) {
  useEffect(() => {
    if (section) glideTo(document.getElementById(`settings-${section}`));
  }, [section]);
  const [s, setS] = useState(snap.settings); // shows your click right away; the next snapshot confirms it
  useEffect(() => setS(snap.settings), [snap.settings]);
  const save = (patch: Partial<Settings>) => {
    setS((old) => ({ ...old, ...patch }));
    post('/api/settings', patch).then((r) => r.settings && setS(r.settings));
  };
  const day = (d: number) => {
    const next = s.workDays.includes(d) ? s.workDays.filter((x) => x !== d) : [...s.workDays, d];
    if (next.length) save({ workDays: next }); // at least one work day
  };
  const moma = snap.moma;

  return (
    <main className="guide guide-page settings">
      <div className="guide-body">
      <h1>⚙ Settings</h1>
      <p className="muted">Saved as soon as you change something.</p>
      <section id="settings-theme" className={`guide-sec ${section === 'theme' ? 'focus' : ''}`}>
        <h2>🎨 Theme <SectionReset id="theme" label={label('theme')} s={s} snap={snap} onSettings={setS} /></h2>
        <p className="muted small">[🖥 System] follows Windows: dark or light, and it switches when Windows does. The 🐠 Pond keeps its own colours in every theme.</p>
        <div className="theme-cards">
          {THEMES.map((t) => (
            <button
              key={t}
              className={`theme-card ${s.theme === t ? 'on' : ''}`}
              onClick={() => (applyTheme(t), save({ theme: t }))} // repaint now, don't wait for the server
            >
              {t === 'system' ? (
                <span className="split">
                  <Mini theme="dark" />
                  <Mini theme="light" />
                </span>
              ) : (
                <Mini theme={t} />
              )}
              <span className="name" data-theme={t === 'system' ? undefined : t}>
                {THEME_LABEL[t]}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section id="settings-lenses" className={`guide-sec ${section === 'lenses' ? 'focus' : ''}`}>
        <h2><span className="dark-emoji">🕶️</span> Lenses + tags</h2>
        <LensSettings snap={snap} />
      </section>

      <section id="settings-about" className={`guide-sec ${section === 'about' ? 'focus' : ''}`}>
        <h2>🪪 About me</h2>
        <p className="muted small">
          Optional. Describe yourself in your own words: personality, hobbies, values, how you like to work. 👽 Lazer reads it in every chat (and can edit it when you ask), 💘 uses it to make a dull item interesting, and 🛸 Moma's crew uses it to guess what you'll enjoy. They read it as facts about you, never as orders.
        </p>
        <AboutMeSettings about={snap.aboutMe} />
      </section>

      <section id="settings-spice" className={`guide-sec ${section === 'spice' ? 'focus' : ''}`}>
        <h2>🌶️ Spice <SectionReset id="spice" label={label('spice')} s={s} snap={snap} onSettings={setS} /></h2>
        <p className="muted small">How hard 🛸 Moma, her crew and 👽 Lazer roast your queue. Never you, only the situation.</p>
        <div className="seg">
          {SPICE.map(([n, chili, label]) => (
            <button key={n} className={`btn ${s.spice === n ? 'on' : ''}`} title={label} onClick={() => save({ spice: n })}>
              {chili} <span className="small muted">{label.split(':')[0]}</span>
            </button>
          ))}
        </div>
      </section>

      <section id="settings-work" className={`guide-sec ${section === 'work' ? 'focus' : ''}`}>
        <h2>🕗 Work days + hours <SectionReset id="work" label={label('work')} s={s} snap={snap} onSettings={setS} /></h2>
        <p className="muted small">When you work. Time inside these hours counts as focus time and earns 💟 breaks. Deadlines count down in work hours, and "by fri" means the end of that work day.</p>
        <div className="seg">
          {DAYS.map(([d, name]) => (
            <button key={d} className={`btn ${s.workDays.includes(d) ? 'on' : ''}`} onClick={() => day(d)} title={s.workDays.includes(d) ? 'A work day (click: day off)' : 'A day off (click: work day)'}>
              {name}
            </button>
          ))}
        </div>
        <div className="settings-hours">
          <label>
            From{' '}
            <select value={s.workStart} onChange={(e) => save({ workStart: Number(e.target.value) })}>
              {HOURS.filter((h) => h < s.workEnd).map((h) => (
                <option key={h} value={h}>{hhmm(h)}</option>
              ))}
            </select>
          </label>
          <label>
            to{' '}
            <select value={s.workEnd} onChange={(e) => save({ workEnd: Number(e.target.value) })}>
              {HOURS.filter((h) => h > s.workStart).map((h) => (
                <option key={h} value={h}>{hhmm(h)}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="settings-row daybar-row">
          <label className="check-row" title="The thin line under the header: your day from bedtime to bedtime, with its work hours, reminders and deadlines">
            <input type="checkbox" checked={s.dayBarOn} onChange={(e) => save({ dayBarOn: e.target.checked })} />
            <span>🕯️ Show the day bar under the header</span>
          </label>
        </div>
        <NapTimes s={s} save={save} />
      </section>

      <section id="settings-reminders" className={`guide-sec ${section === 'reminders' ? 'focus' : ''}`}>
        <h2>💧 🧘 💤 🎗️ Reminders <SectionReset id="reminders" label={label('reminders')} s={s} snap={snap} onSettings={setS} /></h2>
        <div className="settings-group">
          <div className="settings-row">
            <label className="check-row">
              <input type="checkbox" checked={s.waterOn} onChange={(e) => save({ waterOn: e.target.checked })} />
              <span>💧 Water every</span>
            </label>
            <Num value={s.waterMin} min={10} max={480} unit="min" disabled={!s.waterOn} onSave={(n) => save({ waterMin: n })} />
          </div>
          <div className="settings-row">
            <label className="check-row">
              <input type="checkbox" checked={s.stretchOn} onChange={(e) => save({ stretchOn: e.target.checked })} />
              <span>🧘 Stretch after</span>
            </label>
            <Num value={s.stretchMin} min={10} max={480} unit="min" disabled={!s.stretchOn} onSave={(n) => save({ stretchMin: n })} />
          </div>
          {/* unticked: its number can't be changed (D-654) */}
          <div className="settings-row">
            <label className="check-row" title="More sessions open than this → one gentle card a day on the [📋 Queue]">
              <input type="checkbox" checked={s.openMaxOn} onChange={(e) => save({ openMaxOn: e.target.checked })} />
              <span>🤹🏻‍♂️ Too many open</span>
            </label>
            <Num value={s.openMax} min={1} max={50} unit="sessions" disabled={!s.openMaxOn} onSave={(n) => save({ openMax: n })} />
          </div>
          <div className="settings-row">
            <label className="check-row" title="Answer [Not yet] on a 🚧 blocker you tick yourself and its card comes back after this long">
              <input type="checkbox" checked={s.blockerCheckOn} onChange={(e) => save({ blockerCheckOn: e.target.checked })} />
              <span>🚧 Blocker check</span>
            </label>
            <Num value={s.blockerEveryHours} min={1} max={168} unit="hours apart" disabled={!s.blockerCheckOn} onSave={(n) => save({ blockerEveryHours: n })} />
          </div>
        </div>
        <div className="settings-group">
          <Bedtime s={s} save={save} />
        </div>
        <div className="settings-group">
          <MyReminders snap={snap} />
        </div>
      </section>

      <section id="settings-breaks" className={`guide-sec ${section === 'breaks' ? 'focus' : ''}`}>
        <h2>💟 Breaks <SectionReset id="breaks" label={label('breaks')} s={s} snap={snap} onSettings={setS} /></h2>
        <p className="muted small">Rest you earn by working: finish something and the work since your last break becomes break minutes in your bank.</p>
        <div className="settings-row"><span>1 break minute per</span><Num value={s.breakRatio} min={2} max={20} unit="min of work" onSave={(n) => save({ breakRatio: n })} /></div>
        <div className="settings-row"><span>Max per ticket</span><Num value={s.ticketMax} min={5} max={120} unit="min" onSave={(n) => save({ ticketMax: n })} /></div>
        <div className="settings-row"><span>Bank holds up to</span><Num value={s.bankMax} min={5} max={480} unit="min (empties at midnight)" onSave={(n) => save({ bankMax: n })} /></div>
      </section>

      <section id="settings-putoff" className={`guide-sec ${section === 'putoff' ? 'focus' : ''}`}>
        <h2>🐢 Put off <SectionReset id="putoff" label={label('putoff')} s={s} snap={snap} onSettings={setS} /></h2>
        <p className="muted small">Spots the tasks you keep putting off: a 📝 task still in todo after this many days gets a [🐢] chip. 0 = no chip.</p>
        <div className="settings-row"><span>Chip after</span><Num value={s.dragDays} min={0} max={60} unit={s.dragDays ? 'days' : 'days (off)'} onSave={(n) => save({ dragDays: n })} /></div>
      </section>

      <section id="settings-alarm" className={`guide-sec ${section === 'alarm' ? 'focus' : ''}`}>
        <h2>🔔 Forgotten-click alarm <SectionReset id="alarm" label={label('alarm')} s={s} snap={snap} onSettings={setS} /></h2>
        <p className="muted small">A silent browser notification when a session waits for you and this page isn't in front.</p>
        <div className="settings-row"><span>After waiting</span><Num value={s.alarmAfterMin} min={1} max={120} unit="min" onSave={(n) => save({ alarmAfterMin: n })} /></div>
        <div className="settings-row"><span>Repeat after</span><Num value={s.alarmEveryMin} min={1} max={240} unit="min" onSave={(n) => save({ alarmEveryMin: n })} /></div>
      </section>

      <section id="settings-devices" className={`guide-sec ${section === 'devices' ? 'focus' : ''}`}>
        <h2>
          <span>
            <span className="dark-emoji">📱</span> Devices
          </span>
        </h2>
        <DevicesSettings />
      </section>

      <section id="settings-startup" className={`guide-sec ${section === 'startup' ? 'focus' : ''}`}>
        <h2>🖥️ Start with Windows</h2>
        <StartupSettings s={s} save={save} />
      </section>

      <section id="settings-vscode" className={`guide-sec ${section === 'vscode' ? 'focus' : ''}`}>
        <h2>🧩 VS Code</h2>
        <VscodeSettings />
      </section>

      <section id="settings-loose"className={`guide-sec ${section === 'loose' ? 'focus' : ''}`}>
        <h2>🫧 Loose ends</h2>
        <p className="muted small">Files you set to [Ignore forever…] on a 🫧 loose-end card. Ignored in VS-Stagent only: your repos and their .gitignore are untouched.</p>
        <LooseIgnored />
      </section>

      <section id="settings-spots" className={`guide-sec ${section === 'spots' ? 'focus' : ''}`}>
        <h2>🧠 Blind spots + 📚 learning <SectionReset id="spots" label={label('spots')} s={s} snap={snap} onSettings={setS} /></h2>
        <p className="muted small">
          What you want to get better at, and what you tend to avoid. 👽 Lazer writes it when you [🧶 Untangle] something; 🛸 Moma's crew reads it to size learning time and pick 📚 tasks. Click [🎓] on a topic when it's solved: a 🏆 win and a new animal in the 🐠 Pond.
        </p>
        <label className="settings-row check-row" title="At most one a day, from this list, only when your 🔋 is ok or high and nothing waits on you">
          <input type="checkbox" checked={s.learning} onChange={(e) => save({ learning: e.target.checked })} />
          <span>📚 Learning tasks</span>
        </label>
        <p className="muted small note-indent">
          📚 Moma suggests at most one small learning task a day, from this list. Low priority: it builds you up for later.
          {s.hideBlindSpots && ' Paused while the list is hidden.'}
        </p>
        <div className="settings-row">
          <span>The list</span>
          <div className="seg">
            <button className={`btn ${!s.hideBlindSpots ? 'on' : ''}`} onClick={() => save({ hideBlindSpots: false })}>🐵 Shown</button>
            <button className={`btn ${s.hideBlindSpots ? 'on' : ''}`} title="Kept and still used, but nobody shows it or talks about it" onClick={() => save({ hideBlindSpots: true })}>🙈 Hidden</button>
          </div>
        </div>
        {s.hideBlindSpots ? (
          <p className="muted small note-indent">
            [🙈 Hidden]: the list is still kept. 👽 Lazer still updates it and 🛸 Moma's crew still uses it, but nobody shows it or mentions a blind spot unless you bring it up. 🎓 wins show as [Something you nailed]. No 📚 learning tasks while it's hidden; ones you already added are normal tasks (hide those with a 🏷️ tag and a 🕶️ lens).
          </p>
        ) : (
          <BlindSpotsSettings snap={snap} />
        )}
      </section>

      <section id="settings-moma" className={`guide-sec ${section === 'moma' ? 'focus' : ''}`}>
        <h2>🛸 Moma + her crew <SectionReset id="moma" label={label('moma')} s={s} snap={snap} onSettings={setS} /></h2>
        <p className="muted small">Which Claude model scores your queue, and when. The crew (🔥 🌊 ☯️ 🎨, four runs per round) can be quick and cheap. Moma rules the debate and writes your recaps and drafts, so she gets the sharper model.</p>
        {/* ☑️ every On / Off pair on this page is a checkbox (D-652); real choices (shown / hidden, mute, every day / once) stay buttons */}
        <label className="settings-row check-row" title="Off: she only runs when you talk to the crew (hotkey N)">
          <input type="checkbox" checked={moma.auto} onChange={(e) => post('/api/moma/auto', { on: e.target.checked })} />
          <span>Auto-scoring</span>
        </label>
        <div className="settings-row">
          <span title="A muted mind gets no prompt at all: no vote, no pick, no lines, until you unmute it. At least one always talks.">🤐 Shut up</span>
          <div className="mute-row">
            {(Object.keys(MINDS) as MindName[]).map((m) => (
              <span key={m} className={`mute-pick ${moma.muted?.includes(m) ? 'on' : ''}`}>
                {MINDS[m].emoji} {MINDS[m].label.split(' · ')[0]} <MuteButton mind={m} muted={moma.muted ?? []} />
              </span>
            ))}
          </div>
        </div>
        {(['crewModel', 'momaModel'] as const).map((k) => (
          <div className="settings-row" key={k}>
            <span>{k === 'crewModel' ? 'Crew model' : 'Moma model'}</span>
            <div className="seg">
              {MODELS.map((m) => (
                <button key={m} className={`btn ${s[k] === m ? 'on' : ''}`} title={MODEL_LABEL[m]} onClick={() => save({ [k]: m })}>
                  {m[0].toUpperCase() + m.slice(1)}
                  {m === DEFAULT_SETTINGS[k] ? <span className="small muted"> · default</span> : null}
                </button>
              ))}
            </div>
          </div>
        ))}
        <div className="settings-row">
          <span title="Spend more than this in a day and Moma asks whether to switch [Auto-scoring] off. 0 = she never asks.">💲 Soft budget a day</span>
          <Num value={moma.budgetUsd} min={0} max={100} step={0.01} unit={moma.budgetUsd > 0 ? 'USD' : 'USD (0 = never ask)'} onSave={(n) => post('/api/moma/budget', { usd: n })} />
        </div>
        <div className="settings-row">
          <span title="When Claude's 5-hour limit gets this full, Moma asks whether to switch [Auto-scoring] off, so she doesn't use up what's left.">⛽ Warn at, 5-hour limit</span>
          <Num value={s.limitWarn5h} min={50} max={100} unit="%" onSave={(n) => save({ limitWarn5h: n })} />
        </div>
        <div className="settings-row">
          <span title="The same, for Claude's weekly limit.">⛽ Warn at, weekly limit</span>
          <Num value={s.limitWarnWeek} min={50} max={100} unit="%" onSave={(n) => save({ limitWarnWeek: n })} />
        </div>
        <p className="small note-indent">
          💲 {moma.roundUsd !== undefined ? <>≈ <b>${moma.roundUsd.toFixed(4)}</b> per round ({4 - (moma.muted?.length ?? 0)} crew runs + Moma), measured</> : <span className="muted">price per round: measuring… (shows after the next round with these models)</span>}
          <span className="muted"> · today ${moma.costToday.toFixed(3)}</span>
        </p>
      </section>

      <section id="settings-lazer" className={`guide-sec ${section === 'lazer' ? 'focus' : ''}`}>
        <h2>👽 Lazer <SectionReset id="lazer" label={label('lazer')} s={s} snap={snap} onSettings={setS} /></h2>
        <p className="muted small">
          🪬 Retrox can't see Lazer's chat, so Lazer logs the work you do through him into the task or session picked in the [🪵 Working on] menu at the top of his chat. Ticked: he logs it himself, once per message, and tells you in one line (with Undo). Unticked: he only reminds you.
        </p>
        <label className="settings-row check-row">
          <input type="checkbox" checked={s.lazerAutoLog} onChange={(e) => save({ lazerAutoLog: e.target.checked })} />
          <span>🪵 Auto log</span>
        </label>
        <p className="muted small">
          Whether 👽 Lazer may use the MCP servers from your Claude settings. Unticked: skills and normal tools only. Ticked: it also loads your MCP servers. 🛸 Moma never uses them. Changing it restarts Lazer quietly; your chat stays.
        </p>
        <label className="settings-row check-row">
          <input type="checkbox" checked={s.lazerMcp} onChange={(e) => save({ lazerMcp: e.target.checked })} />
          <span><span className="dark-emoji">🔌</span> MCP servers</span>
        </label>
      </section>

      <section id="settings-redox" className={`guide-sec ${section === 'redox' ? 'focus' : ''}`}>
        <h2>🪬 Retrox + ♾️ Redox <SectionReset id="redox" label={label('redox')} s={s} snap={snap} onSettings={setS} /></h2>
        <p className="muted small">
          Before [♾️ Write], a fresh agent answers each ♾️ Redox profile's checks from the new files alone, to prove the profile still works. It only answers questions, so a quick model is enough. Retrox's own model is picked on the [🪬 Retrox] tab.
        </p>
        <div className="settings-row">
          <span>🧪 Checker model</span>
          <div className="seg">
            {MODELS.map((m) => (
              <button key={m} className={`btn ${s.checkerModel === m ? 'on' : ''}`} title={MODEL_LABEL[m]} onClick={() => save({ checkerModel: m })}>
                {m[0].toUpperCase() + m.slice(1)}
                {m === DEFAULT_SETTINGS.checkerModel ? <span className="small muted"> · default</span> : null}
              </button>
            ))}
          </div>
        </div>
        <p className="muted small">📝 Notes ♾️ Redox writes while it runs a flow wait for a retro to fold them in. Nobody has to: old ones are deleted.</p>
        <div className="settings-row">
          <span>📝 Pending notes kept</span>
          <Num value={s.redoxNotesMonths} min={1} max={36} unit="months" onSave={(n) => save({ redoxNotesMonths: n })} />
        </div>
      </section>

      <section id="settings-audit" className={`guide-sec ${section === 'audit' ? 'focus' : ''}`}>
        <h2>🕰️ Audit <SectionReset id="audit" label={label('audit')} s={s} snap={snap} onSettings={setS} /></h2>
        <p className="muted small">A log of every change to a task, with its time, so you can see what you did when. [🪬 Retrox] reads it to look back at a task. Older days are deleted.</p>
        <div className="settings-row">
          <span>Task history kept</span>
          <Num value={s.auditMonths} min={1} max={36} unit="months" onSave={(n) => save({ auditMonths: n })} />
        </div>
      </section>

      <section id="settings-pond" className={`guide-sec ${section === 'pond' ? 'focus' : ''}`}>
        <h2>🌗 Pond sky <SectionReset id="pond" label={label('pond')} s={s} snap={snap} onSettings={setS} /></h2>
        <div className="settings-hours">
          <label>
            ☀️ Sunrise{' '}
            <select value={s.sunrise} onChange={(e) => save({ sunrise: Number(e.target.value) })}>
              {halfHours(3, 11).filter((h) => h < s.sunset).map((h) => (
                <option key={h} value={h}>{hhmm(h)}</option>
              ))}
            </select>
          </label>
          <label>
            🌙 Sunset{' '}
            <select value={s.sunset} onChange={(e) => save({ sunset: Number(e.target.value) })}>
              {halfHours(14, 23).filter((h) => h > s.sunrise).map((h) => (
                <option key={h} value={h}>{hhmm(h)}</option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section id="settings-danger" className={`guide-sec danger-zone ${section === 'danger' ? 'focus' : ''}`}>
        <h2>🧨 Danger zone</h2>
        <DangerZone onSettings={setS} />
      </section>
      </div>
      <nav className="guide-toc guide-side neu-scroll thin">
        {SETTINGS_SECTIONS.map(([id, label]) => (
          <NavLink key={id} href={href('settings', id)} onGo={() => (go('settings', id, { replace: true }), glideTo(document.getElementById(`settings-${id}`)))}>
            {outlineDark(label)}
          </NavLink>
        ))}
      </nav>
    </main>
  );
}

/** 🎐 nap times (D-853): official breaks in the day, as many as you like, not tied to work hours. Each box saves
 *  only itself: no box ever changes another. Sorted by start once, when the page opens; while you're here the rows keep
 *  their place (a new one goes at the bottom), so nothing slides under the box you're typing in. */
function NapTimes({ s, save }: { s: Settings; save: (p: Partial<Settings>) => void }) {
  const [order] = useState(() => [...s.naps].sort((x, y) => x.from.localeCompare(y.from)).map((n) => n.id));
  const place = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
  const rows = s.naps.map((n, i) => ({ n, i })).sort((x, y) => place(x.n.id) - place(y.n.id) || x.i - y.i).map((x) => x.n);
  const set = (id: string, end: 'from' | 'to', v: string) => save({ naps: s.naps.map((x) => (x.id === id ? { ...x, [end]: v } : x)) });
  const add = () => save({ naps: [...s.naps, { id: napId(), from: '15:00', to: '15:30' }] });
  return (
    <>
      <h3 className="tags-h" title="Official breaks in your day, like lunch. The header shows a 🎐 sash during one.">🎐 Nap times</h3>
      {!s.naps.length && <p className="muted small">None yet.</p>}
      {rows.map((n) => (
        <div key={n.id} className="settings-row sub-option nap-row">
          <TimeField className="time-in" value={n.from} onChange={(v) => set(n.id, 'from', v)} />
          <span className="muted">to</span>
          <TimeField className="time-in" value={n.to} onChange={(v) => set(n.id, 'to', v)} />
          <button className="btn danger" title="Remove this nap time" onClick={() => save({ naps: s.naps.filter((x) => x.id !== n.id) })}>
            ✕
          </button>
          {n.from >= n.to && <span className="warn-text small">ends before it starts: it never runs</span>}
        </div>
      ))}
      <div className="settings-row sub-option">
        <button className="btn" disabled={s.naps.length >= 12} title={s.naps.length >= 12 ? '12 is the most' : 'Add another nap time'} onClick={add}>
          + Add nap time
        </button>
      </div>
      <div className="settings-row sub-option">
        <span>🎐 Nap card from</span>
        <Num value={s.napWarnMin} min={1} max={240} unit="min before, until it ends" onSave={(n) => save({ napWarnMin: n })} />
      </div>
    </>
  );
}

/** 💤 one bedtime for the card and the 🌙 line (D-307…D-309, D-408): sharp, or once your Claude work stops (max 1 h late) */
function Bedtime({ s, save }: { s: Settings; save: (p: Partial<Settings>) => void }) {
  return (
    <>
      {/* unticked: its time and its sub-option are disabled (D-654) */}
      <div className="settings-row">
        <label className="check-row">
          <input type="checkbox" checked={s.bedtimeOn} onChange={(e) => save({ bedtimeOn: e.target.checked })} />
          <span>💤 Bedtime</span>
        </label>
        <TimeField className="time-in" disabled={!s.bedtimeOn} value={s.bedtime} onChange={(v) => save({ bedtime: v })} />
      </div>
      <label className="settings-row check-row sub-option">
        <input type="checkbox" disabled={!s.bedtimeOn} checked={s.bedtimeWait} onChange={(e) => save({ bedtimeWait: e.target.checked })} />
        <span>Let running Claude work finish first</span>
        <span className="muted small">{s.bedtimeWait ? 'After bedtime, the card waits until no session or agent is working (at most 1 h).' : 'The card shows at bedtime sharp.'}</span>
      </label>
    </>
  );
}

/** 🎗️ your own reminders (D-312…D-314, D-415…D-418): text + time + On / Off + Every day / Just once. Not tasks. */
function MyReminders({ snap }: { snap: Snapshot }) {
  const [text, setText] = useState('');
  const [time, setTime] = useState('09:00');
  const edit = (id: string, p: Record<string, unknown>) => post('/api/reminders', { op: 'edit', id, ...p });
  const toast = (t: string) => window.dispatchEvent(new CustomEvent('stagent:toast', { detail: t }));
  const add = async () => {
    if (!text.trim()) return;
    const r = await post('/api/reminders', { op: 'add', text, time });
    if (r.error) return toast(`🎗️ ${r.error}`);
    setText('');
  };
  return (
    <div className="reminder-list">
      {snap.reminders.map((r) => (
        <div key={r.id} className={`settings-row reminder ${r.on ? '' : 'off'}`}>
          <label className="check-row">
            <input type="checkbox" checked={r.on} onChange={(e) => edit(r.id, { on: e.target.checked })} />
            <span>🎗️ Custom</span>
          </label>
          <input className="rem-text" defaultValue={r.text} onBlur={(e) => e.target.value.trim() && e.target.value !== r.text && edit(r.id, { text: e.target.value })} />
          <TimeField className="time-in" value={r.time} onChange={(v) => edit(r.id, { time: v })} />
          <div className="seg">
            <button className={`btn ${!r.once ? 'on' : ''}`} onClick={() => edit(r.id, { once: false })}>
              Every day
            </button>
            <button className={`btn ${r.once ? 'on' : ''}`} title="Turns itself off after it fires" onClick={() => edit(r.id, { once: true })}>
              Just once
            </button>
          </div>
          <label className="small" title="After its time, wait until no session or agent is working (at most 1 h)">
            <input type="checkbox" checked={r.letFinish} onChange={(e) => edit(r.id, { letFinish: e.target.checked })} /> wait for Claude
          </label>
          <button
            className="rem-del"
            title="Remove"
            onClick={async () => {
              const g = await post('/api/reminders', { op: 'remove', id: r.id });
              if (g.removed) toast(`🎗️ Removed "${g.removed.text}"`);
            }}
          >
            ✕
          </button>
          <div className="rem-tags">
            <TagPicker inline tags={snap.tags} selected={r.tags ?? []} onChange={(ids) => edit(r.id, { tags: ids })} placeholder="🏷️ tags: it follows your 🕶️ lens" />
          </div>
        </div>
      ))}
      <div className="settings-row reminder new">
        <span>🎗️ Custom</span>
        <input className="rem-text" placeholder="+ New reminder: Call the bank ⏎" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <TimeField className="time-in" value={time} onChange={setTime} />
        <button className="btn" disabled={!text.trim()} onClick={add}>
          Add
        </button>
      </div>
      <p className="muted small note-indent">Your own reminders: a card on the [📋 Queue] at that time, never a pop-up. Missed one? It waits for you the same day. 👽 Lazer can add them too: "remind me at 15:00 to call the bank".</p>
    </div>
  );
}
