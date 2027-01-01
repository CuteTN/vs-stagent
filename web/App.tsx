import { DevicesButton, PairPrompt } from './Devices.tsx';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { isBusy, MINDS, type JumpResult, type LazerState, type RetroxState, type SessionView, type Snapshot, type Suggestion, type TaskView } from '../shared/types.ts';
import { ActionPanel, afterBreak, ago, breakNow, confirmThen, DebateToggle, dueTip, dur, Effort, glideTo, hhmm, LedgerBox, nextRunText, post, PriorityBox, ScoreBadge, TooltipLayer, useFold, untangleWith, interestingWith, useNow, WorkLogToggle, HistoryToggle, RunLabelLink, type ActionButton, type Editing } from './bits.tsx';
import { LazerView } from './Lazer.tsx';
import { RetroxView } from './Retrox.tsx';
import { RedoxPage } from './RedoxPage.tsx';
import { PondTab } from './Pond.tsx';
import { SettingsPage } from './Settings.tsx';
import { useTheme } from './theme.ts';
import { currentTab, go, href, itemHref, refOf, resolveRef, setParam, useRoute, type Tab } from './router.ts';
import { NavLink } from './NavLink.tsx';
import { applySettings, setDaysOffLive } from '../shared/settings.ts';
import { EnergyChip, StatsTab } from './Stats.tsx';
import { NapCard, napNow } from './Nap.tsx';
import { BadgesButton, BadgesTab, setBadges, useBadgeToasts } from './Badges.tsx';
import { emit } from './events.ts';
import { GamePage } from './Game.tsx';
import { AlarmButton, AwayCard, BankChip, BreakQueue, BreakTicket, NowTicket, TicketToast, useAlarm, WinsStrip } from './Coach.tsx';
import { QuorumView } from './Quorum.tsx';
import { CalendarTab } from './Calendar.tsx';
import { CheckpointNote, openLink, PickCtx, QuickAdd, shownBlocked, SuggestionCard, taskApi, TaskItem, TaskPicker, useHoldTick } from './Tasks.tsx';
import { demo, demoLazer, demoRetrox, demoSnapshot, useDemo } from './demo.ts';
import { Tour } from './Tour.tsx';
import { GuidePage } from './Guide.tsx';
import { QuizBankPage, QuizPopup } from './Quiz.tsx';
import { HealthNotice } from './Startup.tsx';
import { HelpMenu, SetupCard, useSetup } from './Help.tsx';
import { LensChip, TagRow, tagApi } from './Tags.tsx';
import { UsageLine, usageOver } from './Usage.tsx';
import { SpinChip } from './Spin.tsx';
import { GhostButton, GhostCard } from './Ghost.tsx';
import { BrainDumpButton, BrainDumpCard, useDumpShown } from './BrainDump.tsx';
import { LooseCards } from './Loose.tsx';
import { DayBar } from './DayBar.tsx';
import { TrickSection } from './Trick.tsx';
import { FeelChip, feelButtons } from './Feel.tsx';
import { endedSessions, needsYou, prioOf, rankQueue, recency, recentOf, runningSessions, scoreOf, sessionEntry, taskEntry, type Entry } from '../shared/queueOrder.ts';
import type { Tag } from '../shared/tags.ts';
import { CAP_WORD, capLine, resetWords, when } from '../shared/capped.ts';
import { DateTimeField } from './DateField.tsx';
import FAVICON from '../assets/vs-stagent-small.svg?raw'; // 🦊 the browser tab's icon


const STATE = {
  'needs-you': { icon: '🔴', word: 'Needs you' },
  done: { icon: '🟢', word: 'Done' },
  working: { icon: '🔵', word: 'Working' },
  background: { icon: '⏳', word: 'Background job' }, // Claude's turn ended; a job it started will wake it
  idle: { icon: '⚪', word: 'Idle' },
  ended: { icon: '⚫', word: 'Ended' },
} as const;

const tint = (s: SessionView) => ({ '--c': s.animal.color, viewTransitionName: `s-${s.id}` }) as CSSProperties;
/** Moma's score when fresh, else the rule score (D-56). */
const eff = (s: SessionView) => s.moma?.score ?? s.score;
/** "Alt+D", "Shift+Y", "J", "Space", "ArrowDown": how a handled shortcut is named in its 📣 fact */
const keyName = (e: KeyboardEvent) => `${e.altKey ? 'Alt+' : ''}${e.shiftKey && /^[a-z]$/i.test(e.key) ? 'Shift+' : ''}${e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key}`;

const S = sessionEntry;
const T = taskEntry;
/** 🧱 the colour of the Queue tab's card count = its most important card: the clock (💤 🎗️) › waiting on you (🚧 📍) › the rest */
const cardTone = (list: Suggestion[]) => (list.some((x) => x.nudge === 'bedtime' || x.nudge === 'reminder') ? 'warn' : list.some((x) => x.blockStep || x.checkpoint) ? 'info' : 'calm');
/** 🚧 the Blocked group's order: time blockers by when they clear, the rest after (by age) */
const blockAt = (t: TaskView) => (t.blocked?.blocker.kind === 'time' ? t.blocked.blocker.at : 9e15 + t.createdAt);
/** 🏝️ Claude finished and only offered something unrelated: nothing waits on you, ranks like idle (D-441, D-471) */
const islandOf = (s: SessionView) => (s.state === 'done' || s.state === 'idle') && s.recap?.doneness === 'nothing-for-you' && !s.recap.old;

/** Live snapshot. Changes morph into place (View Transitions) — cards slide to their new spot instead of jumping. */
function useSnapshot(): [Snapshot | null, LazerState | null, RetroxState | null] {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [lazer, setLazer] = useState<LazerState | null>(null);
  const [retrox, setRetrox] = useState<RetroxState | null>(null);
  useEffect(() => {
    const es = new EventSource('/api/events');
    let drawn = false;
    es.addEventListener('snapshot', (e) => {
      const next: Snapshot = JSON.parse((e as MessageEvent).data);
      // never freeze the page mid-typing / mid-chat (📍 notes and steps are typed in place on the cards too)
      const typing = !!document.querySelector('.editor, .lazer-tab, .retrox-tab') || ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName ?? '');
      // a transition paints the old/new page in a layer ABOVE everything → during a break the queue would flash over
      // the pond, and on the Pond tab the canvas would freeze mid-swim. Plain update there.
      const calm = !!next.coach?.brk || demo.on || !!document.querySelector('.pond-tab');
      // the first one after a load has nothing to glide from, and the 📜 scroll restore lands mid-transition: the
      // cards' layer would stay at the top, over the header, until it ends
      const first = !drawn;
      drawn = true;
      if (document.startViewTransition && !document.hidden && !typing && !calm && !first) {
        document.startViewTransition(() => flushSync(() => setSnap(next)));
      } else setSnap(next);
    });
    // 👽 Lazer streams on its own channel (token by token) — plain state update, no view transition
    es.addEventListener('lazer', (e) => setLazer(JSON.parse((e as MessageEvent).data)));
    es.addEventListener('retrox', (e) => setRetrox(JSON.parse((e as MessageEvent).data))); // 🪬 same idea
    es.addEventListener('badges', (e) => setBadges(JSON.parse((e as MessageEvent).data))); // 🏅 its own channel too
    // 📱 🚩 notifyTest (Phase 29a): what would buzz your phone, shown on this PC instead. Only one tab shows it: the
    // notification's tag makes the others replace it with the same one
    es.addEventListener('devices', (e) => window.dispatchEvent(new CustomEvent('stagent:devices', { detail: JSON.parse((e as MessageEvent).data) }))); // 📱 who waits for your OK
    es.addEventListener('notify', (e) => {
      const n: { tag: string; title: string; body: string } = JSON.parse((e as MessageEvent).data);
      if ('Notification' in window && Notification.permission === 'granted') new Notification(`📱 ${n.title}`, { body: n.body, tag: `stagent-phone-${n.tag}` });
    });
    // the browser keeps a left page alive for its Back button, live line included, and allows only 6 lines per address:
    // after a few typed addresses the next page hung for a minute (D-1115). So hang up on leaving, reload on Back.
    const leave = () => es.close();
    const back = (e: PageTransitionEvent) => e.persisted && location.reload();
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', back);
    return () => {
      es.close();
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', back);
    };
  }, []);
  return [snap, lazer, retrox];
}

function HookStatus({ hooks, now }: { hooks: Snapshot['hooks']; now: number }) {
  if (!hooks.installed) return <span className="hook off" title="Hooks not installed — see INSTALL.md"><span className="dark-emoji">🔌</span> hooks off</span>;
  if (!hooks.lastEventAt)
    return (
      <span className="hook wait" title="Installed. Events start once a Claude session opened AFTER the install gets a prompt.">
        <span className="dark-emoji">🔌</span> hooks waiting
      </span>
    );
  if (hooks.missing?.length)
    return (
      <span className="hook wait" title={`An older set of hooks: ❔ → 🔧 Prerequisites → [Update] adds ${hooks.missing.join(', ')}${hooks.missing.includes('StopFailure') ? ' (⛽ Capped: a session the usage limit stopped)' : ''}`}>
        <span className="dark-emoji">🔌</span> update hooks
      </span>
    );
  return (
    <span className="hook on" title={`Last hook event ${ago(hooks.lastEventAt, now)} ago`}>
      <span className="dark-emoji">🔌</span> live
    </span>
  );
}


/** 💤 "I'm here": max once a minute, only while this tab is visible AND you move / type / scroll in it (D-132). */
function usePageHeartbeat() {
  useEffect(() => {
    let last = 0;
    const beat = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 60_000) return;
      last = Date.now();
      void post('/api/here', {});
    };
    const evs = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'focus'] as const;
    evs.forEach((e) => window.addEventListener(e, beat, { passive: true }));
    document.addEventListener('visibilitychange', beat); // coming back to the tab counts
    beat();
    return () => (evs.forEach((e) => window.removeEventListener(e, beat)), document.removeEventListener('visibilitychange', beat));
  }, []);
}

/** Tab title count + favicon dot (D-37: visual only). */
function useTabSignals(needsYou: number, done: number) {
  useEffect(() => {
    const n = needsYou + done;
    document.title = n ? `(${n}) VS-Stagent` : 'VS-Stagent';
    const dot = needsYou ? '#FF4F5E' : done ? '#4FD36B' : '';
    // 🦊 the app icon's small drawing (D-1146), the dot bottom right like on the icon next to the clock
    const svg = dot ? FAVICON.replace('</svg>', `<circle cx="196" cy="196" r="54" fill="${dot}" stroke="#23262e" stroke-width="16"/></svg>`) : FAVICON;
    const link = document.querySelector<HTMLLinkElement>('link[rel=icon]');
    if (link) link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }, [needsYou, done]);
}

// ---- app -------------------------------------------------------------------
type Toast = { text: string; retryId?: string; retryPrompt?: string; undo?: () => void; kind: 'ok' | 'warn' | 'err' };

export function App() {
  const [realSnap, realLazer, realRetrox] = useSnapshot();
  const isDemo = useDemo(); // 👋 during a tour the page shows the demo world; your real data keeps flowing underneath, untouched
  const snap = isDemo ? demoSnapshot() : realSnap;
  const dumpShown = useDumpShown(snap?.brainDump); // 📬 open, or Lazer's proposals wait for your tick
  const lazer = isDemo ? demoLazer() : realLazer;
  const retrox = isDemo ? demoRetrox() : realRetrox; // the tour shows its own retro, never yours
  useTheme(realSnap?.settings.theme); // 🎨 (D-214): your theme, even during the tour
  if (realSnap?.daysOff) setDaysOffLive(realSnap.daysOff); // ⛱️ the 🐉 streak + start-by read them (D-550)
  if (realSnap?.settings) applySettings(realSnap.settings); // 🕗 quick-add's "by fri" = the end of YOUR work day (D-202); cheap, so every render
  const [lazerFocus, setLazerFocus] = useState(0); // bump → the Lazer box gets the cursor
  // anything (task link, 💡 suggestion) can hand work to Lazer: it sends, we switch to the 👽 tab
  useEffect(() => {
    const go = () => (setTab('lazer'), setLazerFocus((n) => n + 1));
    window.addEventListener('stagent:lazer', go);
    return () => window.removeEventListener('stagent:lazer', go);
  }, []);
  const now = useNow();
  usePageHeartbeat();
  // 🔗 the tab (and item / section) live in the URL (D-219…D-222): a refresh puts you back where you were
  const route = useRoute();
  const tab = route.tab;
  /** switching tabs = a history entry; the selected item rides along on the Queue / Quorum */
  const setTab = (next: Tab | ((t: Tab) => Tab)) => {
    const t = typeof next === 'function' ? next(currentTab()) : next;
    go(t, t === 'queue' || t === 'quorum' ? selectedRef.current : undefined);
  };
  /** where a tab link points: the same place setTab goes (the selected item rides along on the Queue / Quorum) */
  const tabHref = (t: Tab) => href(t, t === 'queue' || t === 'quorum' ? selectedRef.current : undefined);
  const [query, setQuery] = useState(() => (route.tab === 'queue' ? (route.params.get('q') ?? '') : ''));
  const [selected, setSelected] = useState<string | null>(null);
  const selectedRef = useRef<string | undefined>(undefined); // the selected item's URL ref, for setTab
  const [fold, setFold] = useState<{ quiet: boolean; doneToday: boolean; ended: boolean; archived: boolean }>(() => {
    try {
      return { quiet: false, doneToday: false, ended: false, archived: false, ...JSON.parse(localStorage.getItem('stagent:fold') ?? '{}') };
    } catch {
      return { quiet: false, doneToday: false, ended: false, archived: false };
    }
  });
  useEffect(() => localStorage.setItem('stagent:fold', JSON.stringify(fold)), [fold]); // open lists stay open after a refresh
  const [editing, setEditing] = useState<Editing>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  // ❓ "Are you sure?" (D-555): any button or key can ask through confirmThen(); this draws it and owns its keys
  const [confirm, setConfirm] = useState<{ text: string; yes: () => unknown } | null>(null);
  useEffect(() => {
    const ask = (e: Event) => setConfirm((e as CustomEvent<{ text: string; yes: () => unknown }>).detail);
    window.addEventListener('stagent:confirm', ask);
    return () => window.removeEventListener('stagent:confirm', ask);
  }, []);
  // 🧘 a break starts you on the 🐠 Pond (a Lazer draft stays, D-451); when it ends you stay where you are and the
  // ticket turns into a "back to work" toast (D-450). Only a break that just started moves you: a refresh mid-break doesn't.
  const brkStart = snap?.coach?.brk?.start;
  useBadgeToasts(); // 🏅 one toast per new badge (D-798)
  // 🐠 a dot on the Pond button when a creature (or a 🗿, one per 10 wins) arrived since you last opened it (D-799)
  const lastWinAt = snap?.coach?.wins.reduce((m, w) => Math.max(m, w.at), 0) ?? 0;
  const [pondSeenAt, setPondSeenAt] = useState(() => {
    const v = localStorage.getItem('stagent.pondSeenAt');
    if (v === null) localStorage.setItem('stagent.pondSeenAt', String(Date.now())); // the first time: what's there already isn't news
    return v === null ? Date.now() : Number(v);
  });
  useEffect(() => {
    if (tab !== 'pond' || !lastWinAt || lastWinAt <= pondSeenAt) return;
    localStorage.setItem('stagent.pondSeenAt', String(lastWinAt));
    setPondSeenAt(lastWinAt);
  }, [tab, lastWinAt, pondSeenAt]);
  const pondNew = tab !== 'pond' && lastWinAt > pondSeenAt && !demo.on;
  // 📣 📊 opened (a fact the page alone sees)
  useEffect(() => void (tab === 'stats' && emit({ type: 'stats:open' })), [tab]);
  // 🎀 the header's mood: the most "right now" one wins: a running break, then a 🎐 nap time, then a day off
  const mood = snap?.coach?.brk ? 'break' : napNow(snap?.settings.naps, now) ? 'nap' : snap?.daysOff?.includes(new Date().toLocaleDateString('en-CA')) ? 'dayoff' : undefined;
  breakNow.on = !!brkStart;
  const lastBrk = useRef(brkStart);
  useEffect(() => {
    const was = lastBrk.current;
    lastBrk.current = brkStart;
    // a break no longer moves you to the 🐠 Pond (D-658, was D-372): you stay put, the 💟 ticket offers [🐠 Pond]
    if (!brkStart && was) setToast({ text: '💟 Break over. Back to work, one thing at a time.', kind: 'ok' });
  }, [brkStart]);
  const [busy, setBusy] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const nowRef = useRef<string | undefined>(undefined);
  // 📌 the header sticks to the top: its height (it wraps on narrow windows) feeds --top-h, so jumps to a card or a
  // Guide section stop below it instead of under it
  const topRef = useRef<HTMLElement>(null);
  // the fixed footer the same way (its rows wrap on narrow windows): --foot-h sizes the full-height tabs and the page's
  // bottom room, so nothing hides under it
  const footRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const top = topRef.current;
    const foot = footRef.current;
    const ro = new ResizeObserver(() => {
      const css = document.documentElement.style;
      if (top) css.setProperty('--top-h', `${top.offsetHeight}px`);
      if (foot) css.setProperty('--foot-h', `${foot.offsetHeight}px`);
    });
    if (top) ro.observe(top);
    if (foot) ro.observe(foot);
    return () => ro.disconnect();
  }, []);
  // 📐 the header never wraps: when it would overflow, text goes in steps, least useful first
  // (1 the app name · 2 "Moma" · 3 "min" on 💟 · 4 the tab names, which then move into tooltips). No ⋯ menu: what's
  // hidden gets forgotten. Measured, not media queries: a long lens name or a big 💟 number shrinks it a step earlier.
  const [fit, setFit] = useState(0);
  const refit = () => {
    const el = topRef.current;
    if (!el) return;
    let level = 0;
    for (; level < 4; level++) {
      el.dataset.fit = String(level); // reading scrollWidth right after = a sync layout at that step
      if (el.scrollWidth <= el.clientWidth + 1) break;
    }
    el.dataset.fit = String(level);
    setFit(level);
  };
  useLayoutEffect(refit); // every render: a chip may have grown (lens name, 💟 minutes, 👻 on)
  useEffect(() => {
    window.addEventListener('resize', refit);
    return () => window.removeEventListener('resize', refit);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 🔔 forgotten-click alarm (D-158) + "while you were away" links: show that session in the queue
  const pick = (id: string) => (setTab('queue'), setQuery(''), setSelected(id), requestAnimationFrame(() => document.getElementById(`s-${id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })));
  useAlarm(realSnap, pick); // 🔔 always on your real data, even mid-tour (D-166)
  // 📍 the hint's "Take me there": show the task, open its checkpoint note for typing (D-414)
  useEffect(() => {
    const go = (e: Event) => {
      const d = (e as CustomEvent<{ id: string; checkpoint?: boolean }>).detail;
      pick(d.id);
      if (d.checkpoint) setTimeout(() => window.dispatchEvent(new CustomEvent('stagent:checkpoint', { detail: d.id })), 350);
    };
    window.addEventListener('stagent:goto', go);
    return () => window.removeEventListener('stagent:goto', go);
  });

  // 👋 tour · 📖 guide · ❔ menu · 🔧 setup (Phase 8)
  const [tour, setTour] = useState<number | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const guideFocus = tab === 'guide' ? route.ref : undefined; // /guide/<section>
  const [setup, setSetup] = useSetup();
  const introDone = () => {
    if (!setup?.firstRun) return;
    void post('/api/intro/seen', {});
    setSetup({ ...setup, firstRun: false });
  };
  const startTour = (step = 0) => {
    setHelpOpen(false);
    setSetupOpen(false);
    setQuery('');
    setSelected(null);
    setEditing(null);
    demo.set(true);
    setTour(step);
  };
  const endTour = (finished: boolean) => {
    demo.set(false); // first, so the "seen" below reaches the server
    // ▶ Show me starts mid-way and runs on to the end too: only a start at the first step is the whole tour
    if (finished) emit({ type: 'tour:finished', full: tour === 0 });
    setTour(null);
    setTab('queue');
    introDone();
    if (finished) setToast({ text: '🛸 Tour done. Your real queue is back. [❔] replays any part of it.', kind: 'ok' });
  };
  const openGuide = (id?: string) => {
    go('guide', id);
    window.setTimeout(() => (id ? glideTo(document.getElementById(`guide-${id}`)) : window.scrollTo({ top: 0 })), 60);
  };
  // a click that would change data during the demo → say so (bits.tsx `post` blocks it)
  useEffect(() => {
    // a plain line = a warning (the demo's "nothing changed"); { text, kind } for anything else (✨ the aura toast)
    const show = (e: Event) => {
      const d = (e as CustomEvent<string | Toast>).detail;
      setToast(typeof d === 'string' ? { text: d, kind: 'warn' } : d);
    };
    window.addEventListener('stagent:toast', show);
    return () => window.removeEventListener('stagent:toast', show);
  }, []);

  const sessions = snap?.sessions ?? [];
  const tasks = snap?.tasks ?? [];
  const byId = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions]);
  const entryById = useMemo(() => new Map<string, Entry>([...sessions.map(S), ...tasks.map(T)].map((e) => [e.id, e])), [sessions, tasks]);
  const q = query.trim().toLowerCase();

  const holdTick = useHoldTick();
  const view = useMemo(() => {
    const active = sessions.filter((s) => !s.archived);
    const openTasks = tasks.filter((t) => !t.archived && t.state !== 'done');
    // 🚧 blocked = out of NOW / the ranking, in its own group at the bottom: not greyed, not folded (D-421)
    // shownBlocked, not t.blocked: a card whose steps you're editing stays put until you fold them (🚧 hold, Tasks.tsx)
    const [top, ...rest] = rankQueue(sessions, tasks, nowRef.current, shownBlocked);
    const blocked = openTasks.filter(shownBlocked).sort((a, b) => blockAt(a) - blockAt(b)).map(T);

    const hit = (...vs: (string | undefined)[]) => vs.some((v) => v?.toLowerCase().includes(q));
    const results: Entry[] = q
      ? [
          ...sessions.filter((s) => hit(s.title, s.folder, s.lastPrompt, s.animal.name, s.gitBranch, s.archived?.reason)).map(S),
          ...tasks.filter((t) => hit(t.title, t.notes, t.leftOff, ...t.subtasks.map((x) => x.title))).map(T),
        ].sort((a, b) => Number(a.kind === 'session' && a.s.state === 'ended') - Number(b.kind === 'session' && b.s.state === 'ended') || recentOf(b) - recentOf(a))
      : [];
    const startOfDay = new Date().setHours(0, 0, 0, 0);
    return {
      now: top,
      upNext: rest.slice(0, 5),
      quiet: rest.slice(5),
      blocked,
      running: runningSessions(sessions),
      ended: endedSessions(sessions).map(S),
      doneToday: tasks.filter((t) => !t.archived && t.state === 'done' && (t.doneAt ?? 0) >= startOfDay).sort((a, b) => b.doneAt! - a.doneAt!).map(T),
      archived: [...sessions.filter((s) => s.archived).map(S), ...tasks.filter((t) => t.archived).map(T)].sort(
        (a, b) => (b.kind === 'session' ? b.s.archived! : b.t.archived!).at - (a.kind === 'session' ? a.s.archived! : a.t.archived!).at,
      ),
      results,
      needsYou: active.filter((s) => s.state === 'needs-you').length,
      done: active.filter((s) => s.state === 'done' && !islandOf(s)).length,
    };
  }, [sessions, tasks, q, holdTick]);

  useEffect(() => {
    nowRef.current = view.now?.id;
  }, [view.now?.id]);

  const vscodeScheme = snap?.vscodeScheme ?? 'vscode';
  const pickable = useMemo(() => ({ tasks, sessions, vscodeScheme }), [tasks, sessions, vscodeScheme]); // 🚧 what a step can wait on (+ 💻 links' scheme)
  // 🔓 a task / session blocker cleared and it was the last 🚧 → one toast (D-422); seen ones never replay
  const readySeen = useRef(new Set<string>());
  useEffect(() => {
    const fresh = (snap?.ready ?? []).filter((r) => !readySeen.current.has(`${r.id}@${r.at}`));
    for (const r of fresh) readySeen.current.add(`${r.id}@${r.at}`);
    if (fresh.length) setToast({ text: fresh.length === 1 ? `🔓 "${fresh[0].title}" is ready` : `🔓 ${fresh.length} tasks are ready: ${fresh.map((r) => r.title).join(', ')}`, kind: 'ok' });
  }, [snap?.ready]);

  const realLive = (realSnap?.sessions ?? []).filter((s) => !s.archived);
  const realNeedsYou = realLive.filter((s) => s.state === 'needs-you').length;
  const realDone = realLive.filter((s) => s.state === 'done' && !islandOf(s)).length;
  useTabSignals(realNeedsYou, realDone);

  // silent taskbar flash when something new waits on you and you're elsewhere (S8)
  const waitingCount = view.needsYou + view.done;
  const cardCount = (snap?.suggestions.length ?? 0) + (snap?.looseEnds?.length ?? 0); // 🧱 the Queue tab's card count (D-470, D-625)
  const realWaiting = realNeedsYou + realDone;
  const lastWaiting = useRef(0);
  useEffect(() => {
    if (realWaiting > lastWaiting.current && !document.hasFocus()) post('/api/flash', {});
    lastWaiting.current = realWaiting;
  }, [realWaiting]);

  // ⚖️ double click in the Quorum → that item in the Queue, selected; a folded list it sits in opens first (then scroll once it has grown)
  const openInQueue = (id: string) => {
    const folded = view.quiet.some((e) => e.id === id) && !fold.quiet ? 'quiet' : view.doneToday.some((e) => e.id === id) && !fold.doneToday ? 'doneToday' : null;
    if (folded) setFold((f) => ({ ...f, [folded]: true }));
    setTab('queue');
    setQuery(''); // a search would hide it
    setSelected(id);
    setTimeout(() => document.getElementById(`s-${id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), folded ? 280 : 30);
  };

  // 👻 📬 started / opened → the Queue, its card scrolled to and glowing. The 👻 card only shows once the server's
  // next snapshot says so, so look for it for a moment instead of once
  useEffect(() => {
    const on = (e: Event) => {
      const sel = (e as CustomEvent).detail === 'dump' ? '.dump-card' : '.ghost-card:not(.dump-card)';
      setTab('queue');
      setQuery(''); // a search shows results, not the reminder cards
      const t0 = Date.now();
      const look = () => {
        const el = document.querySelector<HTMLElement>(sel);
        if (!el) return void (Date.now() - t0 < 3000 && setTimeout(look, 80));
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        el.classList.remove('flash');
        void el.offsetWidth; // restart the glow when it's already glowing
        el.classList.add('flash');
      };
      setTimeout(look, 30);
    };
    window.addEventListener('stagent:show-card', on);
    return () => window.removeEventListener('stagent:show-card', on);
  }, []);

  // keyboard order = what's visible, top to bottom
  const order = useMemo(() => {
    if (q) return view.results.map((s) => s.id);
    return [
      ...(view.now ? [view.now] : []),
      ...view.upNext,
      ...(fold.quiet ? view.quiet : []),
      ...view.running.map(S),
      ...(fold.doneToday ? view.doneToday : []),
      ...(fold.ended ? view.ended.slice(0, 50) : []),
      ...(fold.archived ? view.archived.slice(0, 50) : []),
    ].map((e) => e.id);
  }, [view, q, fold]);

  async function jump(id: string, opts: { force?: boolean; prompt?: string } = {}): Promise<void> {
    if (breakNow.on) return afterBreak('jump in', (): unknown => jump(id, opts)); // 🧘 D-374
    setBusy(id);
    // Claude's extension ignores `&prompt=` when the session's tab is already open
    // ("Session is already open. Your prompt was not applied"). So: always copy to the clipboard,
    // and only send the prompt in the link when the session is ended (it reopens in a new tab → real prefill).
    const prompt = opts.prompt?.trim();
    const ended = byId.get(id)?.state === 'ended';
    let copied = false;
    if (prompt) copied = await navigator.clipboard.writeText(prompt).then(() => true, () => false);
    try {
      const r: JumpResult = await post('/api/jump', { id, force: opts.force, prompt: ended ? prompt : undefined });
      if (r.ok)
        setToast({
          text: !prompt
            ? 'Jumped. Go get it.'
            : ended
              ? 'Reopened with your message in the box. Press Enter in VSCode.'
              : copied
                ? '📋 Message copied. In VSCode: Ctrl+V, then Enter.'
                : "Jumped, but the clipboard was blocked. Here's your message:\n" + prompt,
          kind: 'ok',
        });
      else if (r.status === 'window-not-confirmed')
        setToast({ text: `${r.message} Not sending the tab link blind — it could duplicate the session.`, retryId: id, retryPrompt: opts.prompt, kind: 'warn' });
      else setToast({ text: r.message ?? 'Jump failed', kind: 'err' });
    } catch {
      setToast({ text: 'Server not reachable', kind: 'err' });
    } finally {
      setBusy(null);
    }
  }

  const actions = {
    jump,
    unarchive: (id: string) => post('/api/archive', { id, unarchive: true }),
    priority: (id: string, priority: number) => (post('/api/priority', { id, priority }), setEditing(null)),
    seen: (id: string) => post('/api/seen', { id }),
    ledger: (id: string, focusMin: number) => (post('/api/ledger', { id, focusMin }), setEditing(null)),
    edit: setEditing,
  };
  const moma = {
    auto: (on: boolean) => post('/api/moma/auto', { on }),
    steer: (text: string) => post('/api/steer', { text }),
    unsteer: (id: string) => post('/api/steer', { remove: id }),
  };

  useEffect(() => {
    if (!toast) return;
    // long enough to read: ~70 ms a character on top of a base, 4–10 s (a 4 s flat cut the ✨ aura toast off mid-sentence)
    const read = Math.min(10_000, Math.max(4_000, 1_500 + toast.text.length * 70));
    const t = setTimeout(() => setToast(null), toast.retryId ? 12_000 : toast.undo ? Math.max(8_000, read) : read);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const did = () => emit({ type: 'key:action', key: keyName(e) });
      if (confirm) {
        // ❓ while it's open, its keys are the only keys: Shift+Y yes · N or Esc no (N is NOT "talk to the crew" here)
        e.preventDefault();
        if (e.shiftKey && e.key.toLowerCase() === 'y') (confirm.yes(), setConfirm(null), did());
        else if ((!e.shiftKey && e.key.toLowerCase() === 'n') || e.key === 'Escape') (setConfirm(null), did());
        return;
      }
      const typing = ['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName);
      // 1–6 = the workflow tabs, in header order (the 🐠 Pond has no key: it is off to the side on purpose).
      // Alt+1–6 work everywhere, even while typing (👽 Lazer has the cursor); plain 1–6 only when not typing (D-213)
      // the 6 workflow tabs in header order, numbers only: letters are for actions (D-428, D-443)
      const ORDER: Tab[] = ['queue', 'quorum', 'calendar', 'lazer', 'retrox', 'stats'];
      const TAB_KEYS: Record<string, Tab> = Object.fromEntries(ORDER.flatMap((t, i) => [[`Digit${i + 1}`, t], [`Numpad${i + 1}`, t]]));
      const tabTo = TAB_KEYS[e.code];
      if (tabTo && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.altKey || (!typing && !editing))) {
        e.preventDefault();
        if (typing) (e.target as HTMLElement).blur();
        setTab(tabTo);
        if (tabTo === 'lazer') setLazerFocus((n) => n + 1);
        did();
        return;
      }
      if (e.key === 'Escape') {
        if (editing || query) did();
        if (editing) setEditing(null);
        else setQuery('');
        (document.activeElement as HTMLElement)?.blur();
        return;
      }
      if (typing && !(e.target === searchRef.current && ['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key))) return;
      if (e.key === '?') return void (setHelpOpen((o) => !o), did()); // ❔ menu (D-168)
      if (e.ctrlKey || e.metaKey || editing) return;
      const i = selected ? order.indexOf(selected) : -1;
      const curE = entryById.get(selected && order.includes(selected) ? selected : (order[0] ?? ''));
      const key = e.key.toLowerCase();
      // Archive, Seen, Done, Delete need Alt: no accidental triggers (D-330, D-360); Done / Archive / Delete ask first (D-555)
      if (e.altKey) {
        const t = curE?.kind === 'task' ? curE.t : undefined;
        const s = curE?.kind === 'session' ? curE.s : undefined;
        if (key === 'd' && t && t.state !== 'done') confirmThen(`Mark "${t.title}" done?`, () => taskApi.action(t.id, 'done'));
        else if ((e.key === 'Delete' || key === 'x') && t) confirmThen(`Delete "${t.title}"?`, () => deleteTasks([t]));
        else if (key === 'a' && t) t.archived ? taskApi.action(t.id, 'unarchive') : setEditing({ id: t.id, kind: 'archive' }); // the reason box asks before it archives
        // sessions are archived in VSCode (we can't write its list); only old ones archived here can come back
        else if (key === 'a' && s) s.archived && s.archived.source !== 'vscode' ? actions.unarchive(s.id) : setToast({ text: 'Archive sessions in VSCode (its session list → [Archive]). VS-Stagent picks it up and counts it as a win.', kind: 'ok' });
        else if (key === 's' && s?.state === 'done') actions.seen(s.id);
        else return;
        e.preventDefault();
        did();
        return;
      }
      if (key === 't') {
        e.preventDefault();
        document.getElementById('quick-add')?.focus();
        did();
        return;
      }
      if (key === 'f') return void (e.preventDefault(), window.dispatchEvent(new Event('stagent:lens')), did()); // 🕶️ the lens menu (D-250)
      if (key === 'i') return void (e.preventDefault(), window.dispatchEvent(new Event('stagent:ghost')), did()); // 👻 start / stop a ghost (D-632)
      if (key === 'b') return void (e.preventDefault(), window.dispatchEvent(new Event('stagent:dump')), did()); // 📬 open / close the brain dump, like I for 👻 (D-782)
      // 📝 task keys: Enter opens the highlighted link · L next link · E edit · P priority · Space start/pause · D done · A archive · +/−
      if (curE?.kind === 'task' && !['j', 'k', 'arrowdown', 'arrowup', '/', 'g', 'q', 'n'].includes(key)) {
        const t = curE.t;
        const links = t.links?.length ?? 0;
        if (e.key === 'Enter') links && (openLink(t, undefined, toastFn), did()); // no link → nothing (D-472)
        // the highlight is view state: saved, but never logged and never a crew run (D-436, D-488)
        else if (key === 'l') links > 1 && (taskApi.update(t.id, { linkSel: ((t.linkSel ?? 0) + 1) % links }), did());
        else if (e.key === ' ') (e.preventDefault(), taskApi.action(t.id, t.state === 'doing' ? 'pause' : 'start'), did());
        else if (key === 'e') (e.preventDefault(), setEditing({ id: t.id, kind: 'task' }), did()); // the editor, always (D-444)
        else if (key === 'p') (e.preventDefault(), setEditing({ id: t.id, kind: 'priority' }), did());
        else if (e.key === '+' || e.key === '=') (taskApi.update(t.id, { priority: t.priority + 10 }), did());
        else if (e.key === '-') (taskApi.update(t.id, { priority: t.priority - 10 }), did());
        return;
      }
      const cur = curE?.kind === 'session' ? curE.s : undefined;
      if (key === 'j' || e.key === 'ArrowDown') {
        e.preventDefault();
        setSelected(order[(i + 1) % order.length] ?? null); // past the last → the first (D-333)
        if (order.length) did();
      } else if (key === 'k' || e.key === 'ArrowUp') {
        e.preventDefault();
        setSelected(order[(i - 1 + order.length) % order.length] ?? null); // and back
        if (order.length) did();
      } else if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
        did();
      }
      else if (key === 'n') (e.preventDefault(), talkToCrew(), did()); // N = talk to the crew (the manual trigger, D-120)
      else if (!cur) return;
      else if (e.key === 'Enter') (jump(cur.id), did());
      else if (key === 'r' && cur.state !== 'ended') (e.preventDefault(), setEditing({ id: cur.id, kind: 'prefill' }), did());
      // sessions are archived in VSCode (we can't write its list); only old ones archived here can come back
      else if (key === 'p') (e.preventDefault(), setEditing({ id: cur.id, kind: 'priority' }), did()); // E on a session: nothing (D-472)
      else if (e.key === '+' || e.key === '=') (actions.priority(cur.id, cur.priority + 10), did());
      else if (e.key === '-') (actions.priority(cur.id, cur.priority - 10), did());
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    if (selected) document.getElementById(`s-${selected}`)?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  // 🔗 selection ⇄ URL (D-220, D-222). Your selection → the URL (replace, never history). The URL → your selection
  // (first load, Back / Forward). Never during the tour: demo items don't belong in your URL.
  const items = useMemo(() => [...(realSnap?.sessions ?? []), ...(realSnap?.tasks ?? [])], [realSnap]);
  const onItems = tab === 'queue' || tab === 'quorum';
  useEffect(() => {
    const it = selected ? items.find((x) => x.id === selected) : undefined;
    selectedRef.current = it ? refOf(it) : selectedRef.current;
    if (!onItems || isDemo || !it || route.ref === selectedRef.current) return;
    go(tab, selectedRef.current, { replace: true });
  }, [selected, items, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!onItems || isDemo || !route.ref) return;
    const it = resolveRef(route.ref, items);
    if (it && it.id !== selected) setSelected(it.id);
  }, [route.ref, items, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  // the search rides in the URL too (?q=), so a refresh keeps it
  useEffect(() => {
    if (tab === 'queue' && !isDemo) setParam('q', query || undefined);
  }, [query, tab, isDemo]);
  // 📜 scroll position per tab: remembered while you scroll, put back once the first data has drawn the page
  useEffect(() => {
    let t: number | undefined;
    const save = () => (window.clearTimeout(t), (t = window.setTimeout(() => sessionStorage.setItem(`stagent:scroll:${currentTab()}`, String(Math.round(window.scrollY))), 150)));
    window.addEventListener('scroll', save, { passive: true });
    return () => window.removeEventListener('scroll', save);
  }, []);
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || !realSnap) return;
    restored.current = true;
    const y = Number(sessionStorage.getItem(`stagent:scroll:${tab}`));
    if (y > 0) requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)));
    else if (tab === 'guide' && route.ref) window.setTimeout(() => document.getElementById(`guide-${route.ref}`)?.scrollIntoView({ block: 'start' }), 60);
  }, [realSnap]); // eslint-disable-line react-hooks/exhaustive-deps

  const live = sessions.filter((s) => s.state !== 'ended').length;
  const openQuorum = (id: string) => (setSelected(id), setTab('quorum'));
  /** N: open Quorum with the cursor in the 🎤 box */
  const talkToCrew = () => {
    setTab('quorum');
    window.setTimeout(() => document.getElementById('jump-in-main')?.focus(), 60);
  };
  const toastFn = (text: string, kind: 'ok' | 'warn' | 'err' = 'ok', undo?: () => void) => setToast({ text, kind, undo });
  const itemProps = { now, selected, busy, editing, byId, actions, onSelect: setSelected, onQuorum: openQuorum, tasks: snap?.tasks ?? [], toast: toastFn, allTags: snap?.tags ?? [] };
  /** 🗑 tasks only (sessions are never deleted) — gone at once, Undo for 8 s, trash keeps the last 30 */
  const deleteTasks = (list: TaskView[]) => {
    if (!list.length) return;
    const ids = list.map((t) => t.id);
    post('/api/task/delete', { ids });
    toastFn(list.length === 1 ? `🗑 Deleted "${list[0].title}"` : `🗑 Deleted ${list.length} tasks`, 'ok', () => post('/api/task/restore', { ids }));
  };
  /** a session card or a task card — same look, same place in the queue */
  const render = (e: Entry, big = false) =>
    e.kind === 'session' ? (
      <Item key={e.id} s={e.s} big={big} {...itemProps} />
    ) : (
      <TaskItem key={e.id} t={e.t} big={big} allTags={snap?.tags ?? []} now={now} selected={selected} editing={editing} apps={snap?.apps ?? []} setEditing={setEditing} onSelect={setSelected} toast={toastFn} onDelete={(t) => deleteTasks([t])} onJump={(id) => actions.jump(id)} />
    );

  return (
    <PickCtx.Provider value={pickable}>
    <div className="app">
      <TooltipLayer />
      <QuizPopup />
      {/* 📐 too narrow → text goes step by step (fit-1 → fit-4), never a wrap, never a hidden ⋯ menu: useHeaderFit */}
      <header className={`top ${mood ? `mood-${mood}` : ''}`} ref={topRef} data-fit={fit}>
        {/* 🎀 a day off / a break tints the header + a sash in its corner says why (D-657): drawn over it, so nothing moves */}
        {mood && (
          <div className="top-sash-clip" aria-hidden>
            <span className="top-sash">{mood === 'break' ? '💟 BREAK' : mood === 'nap' ? '🎐 NAP TIME' : '⛱️ DAY OFF'}</span>
          </div>
        )}
        <div className="brand" title={fit >= 1 ? 'VS-Stagent' : undefined}>
          <span className="logo glyph">🛸</span>
          <span className="fit-1"> VS-Stagent</span>
        </div>
        <nav className="tabs">
          <NavLink className={tab === 'queue' ? 'tab on' : 'tab'} title={fit >= 4 ? 'Queue (1)' : undefined} href={tabHref('queue')} onGo={() => setTab('queue')}>
            <span className="glyph">{snap?.coach?.brk ? "👿" : "📋"}</span>
            <span className="fit-4"> Queue</span>
            {waitingCount > 0 && <span className={`count ${view.needsYou ? 'red' : 'green'}`}>{waitingCount}</span>}
            {/* 🧱 cards live on the Queue only; from elsewhere you see how many, coloured by the most important (D-470) */}
            {/* …🫧 loose-end cards count too: same list, same look (D-625); a reminder still outranks them for the colour */}
            {tab !== 'queue' && cardCount > 0 && (
              <span
                className={`count cards ${(snap?.suggestions.length ?? 0) && cardTone(snap!.suggestions) !== 'calm' ? cardTone(snap!.suggestions) : snap?.looseEnds?.length ? 'info' : 'calm'}`}
                title={[...(snap?.suggestions ?? []).map((x) => `${x.emoji} ${x.title}`), ...(snap?.looseEnds ?? []).map((c) => `🫧 ${c.kind === 'steps' ? `${c.itemTitle}: steps left` : (c.repo ?? '').split(/[\\/]/).pop()}`)].join('\n')}
              >
                {cardCount}
              </span>
            )}
          </NavLink>
          <NavLink className={tab === 'quorum' ? 'tab on' : 'tab'} title={fit >= 4 ? 'Quorum (2)' : undefined} href={tabHref('quorum')} onGo={() => setTab('quorum')}>
            <span className="glyph">⚖️</span>
            <span className="fit-4"> Quorum</span>
          </NavLink>
          <NavLink className={tab === 'calendar' ? 'tab on' : 'tab'} title="📅 Calendar (3): days off, deadlines, blockers, wins" href={tabHref('calendar')} onGo={() => setTab('calendar')}>
            <span className="glyph">📅</span>
            <span className="fit-4"> Calendar</span>
          </NavLink>
          <NavLink className={tab === 'lazer' ? 'tab on' : 'tab'} title={fit >= 4 ? 'Lazer (4)' : undefined} href={tabHref('lazer')} onGo={() => (setTab('lazer'), setLazerFocus((n) => n + 1))}>
            <span className="glyph">👽</span>
            <span className="fit-4"> Lazer</span>
            {lazer?.status === 'thinking' && <span className="lazer-dot thinking" title="Lazer is thinking">💭</span>}
            {lazer?.status === 'waiting' && <span className="lazer-dot waiting" title="Lazer waits for your answer on a card" />}
          </NavLink>
          <NavLink className={tab === 'retrox' ? 'tab on' : 'tab'} title="🪬 Retrox (5): a retro of something you finished" href={tabHref('retrox')} onGo={() => setTab('retrox')}>
            <span className="glyph">🪬</span>
            <span className="fit-4"> Retrox</span>
            {retrox?.status === 'thinking' && <span className="lazer-dot thinking" title="Retrox is thinking"><span className="snow-spin">❄️</span></span>}
            {retrox?.status === 'waiting' && <span className="lazer-dot waiting" title="Retrox asked you a question" />}
          </NavLink>
          <NavLink className={tab === 'stats' ? 'tab on' : 'tab'} title={fit >= 4 ? 'Stats (6)' : undefined} href={tabHref('stats')} onGo={() => setTab('stats')}>
            <span className="glyph">📊</span>
            <span className="fit-4"> Stats</span>
          </NavLink>
        </nav>
        {/* right: the side things. 🐠 Pond lives here, away from the workflow tabs: one wrong click shouldn't pull you into the fish */}
        <div className="meta">
          <AlarmButton />
          {snap?.lenses && <LensChip snap={snap} />}
          {snap?.energy && <EnergyChip energy={snap.energy} />}
          <NavLink className={tab === 'pond' ? 'pond-chip on' : 'pond-chip'} data-tour="pond-btn" title={pondNew ? '🐠 Pond: someone new arrived' : '🐠 Pond'} href={tabHref('pond')} onGo={() => setTab('pond')}>
            <span className="glyph">🐠</span>
            {pondNew && <span className="new-dot" aria-label="new" />}
          </NavLink>
          <BadgesButton on={tab === 'badges'} href={tabHref('badges')} onGo={() => setTab('badges')} />
          {snap && <GhostButton ghost={snap.ghost} />}
          {snap && <BrainDumpButton />}
          {snap?.coach && <BankChip coach={snap.coach} />}
          {/* 🎮 next to the 💟 chip, only while you have a 🪙 coin (D-884) */}
          {!!snap?.coach?.coins && (
            <NavLink className={tab === 'game' ? 'pond-chip on' : 'pond-chip'} data-tour="game-btn" title={snap.coach.freeCoins ? '🎮 Game · 🚩 test coins' : `🎮 Game · 🪙 ${snap.coach.coins} coin${snap.coach.coins === 1 ? '' : 's'}: each wins you an animal`} href={tabHref('game')} onGo={() => setTab('game')}>
              <span className="glyph dark-emoji">🎮</span>
              <span className="fit-3"> Game</span>
            </NavLink>
          )}
          <DevicesButton />
          {snap?.moma && <MomaSwitch status={snap.moma} onToggle={moma.auto} />}
          <NavLink className={`help-btn ${tab === 'settings' ? 'on' : ''}`} data-tour="settings" title="Settings" href={tabHref(tab === 'settings' ? 'queue' : 'settings')} onGo={() => setTab((t) => (t === 'settings' ? 'queue' : 'settings'))}>
            <span className="glyph">⚙</span>
          </NavLink>
          <HelpMenu open={helpOpen} setOpen={setHelpOpen} onTour={() => startTour(0)} onGuide={openGuide} onSetup={() => setSetupOpen(true)} />
        </div>
        {snap?.settings.dayBarOn !== false && <DayBar bar={snap?.dayBar} now={now} />}
      </header>

      {/* Moma switched herself off (limits) or is over today's budget — kind, one click */}
      {snap?.moma?.pausedReason && !snap.moma.auto && (
        <div className="notice">
          <span className="notice-icon">🛸</span>
          <div>
            <b>Moma switched herself off.</b> Looks like you're out of tokens, so she stopped before burning more.
            <div className="small muted">{snap.moma.pausedReason}</div>
          </div>
          <button className="btn" onClick={() => moma.auto(true)}>
            Back on
          </button>
        </div>
      )}
      {/* 💲 0 = never nudge (D-316) */}
      {snap?.moma?.auto && snap.moma.budgetUsd > 0 && snap.moma.costToday > snap.moma.budgetUsd && (
        <div className="notice">
          <span className="notice-icon">🛸</span>
          <div>
            <b>
              Moma has spent ${snap.moma.costToday.toFixed(2)} today
            </b>{' '}
            (your soft budget: ${snap.moma.budgetUsd.toFixed(2)}). [Turn auto off] puts her on manual: she still answers when you talk to the crew (hotkey <kbd>N</kbd>).
          </div>
          <button className="btn" onClick={() => moma.auto(false)}>
            Turn auto off
          </button>
        </div>
      )}

      {/* ⛽ near Claude's plan limit: same kind nudge as the budget (D-635); thresholds on ⚙ */}
      {snap?.moma?.auto && (() => {
        const over = usageOver(snap.usage, snap.settings);
        return over ? (
          <div className="notice">
            <span className="notice-icon">⛽</span>
            <div>
              <b>
                Your {over.which} Claude limit is at {over.pct}%
              </b>
              {over.resets ? ` (resets ${over.resets})` : ''}. [Turn auto off] so Moma doesn't eat the rest? She still answers when you talk to the crew (hotkey <kbd>N</kbd>).
            </div>
            <button className="btn" onClick={() => moma.auto(false)}>
              Turn auto off
            </button>
          </div>
        ) : null;
      })()}

      {tab === 'queue' && snap?.steering && <Steering notes={snap.steering} onAdd={moma.steer} onRemove={moma.unsteer} />}

      {/* the page was rebuilt but an old server still answers (it doesn't send `hooks`) */}
      {snap && !snap.hooks && (
        <div className="notice">
          <span className="notice-icon">♻️</span>
          <div>
            <b>The running server is older than this page.</b>
            <div className="small">
              Re-run <code>start-vs-stagent.cmd</code> (or <code>./start-vs-stagent.sh</code>). It stops the old server and starts the new one.
            </div>
          </div>
        </div>
      )}

      {snap?.health && <HealthNotice health={snap.health} />}

      {/* only when hooks aren't installed at all — a one-time setup notice, not a permanent fixture */}
      {snap?.hooks && !snap.hooks.installed && (
        <div className="notice">
          <span className="notice-icon">🔌</span>
          <div>
            <b>One-time setup:</b> install the hooks so [🔴 Needs you] can show.
            <div className="small">
              Run <code>node scripts/install-hooks.mjs</code>, then open a new Claude session. [🟢 Done] already works without
              them. See <code>INSTALL.md</code>.
            </div>
          </div>
        </div>
      )}

      {tab === 'quorum' && snap?.moma ? (
        <main className="quorum-tab" data-tour="quorum">
          <QuorumView snap={snap} focus={selected} onSelect={setSelected} onJump={(id) => jump(id)} onOpenTask={openInQueue} />
        </main>
      ) : tab === 'settings' && snap?.settings ? (
        <SettingsPage snap={snap} section={route.ref} />
      ) : tab === 'quizzes' ? (
        <QuizBankPage />
      ) : tab === 'redox' ? (
        <RedoxPage name={route.ref} run={route.rest[0] === 'run' ? route.rest[1] : undefined} tick={snap} />
      ) : tab === 'guide' ? (
        <GuidePage focus={guideFocus} onTour={startTour} onSetup={() => setSetupOpen(true)} />
      ) : tab === 'calendar' && snap ? (
        <CalendarTab snap={snap} day={route.ref} onPick={pick} />
      ) : tab === 'retrox' ? (
        <RetroxView retrox={retrox} routeRef={route.ref} snap={snap} />
      ) : tab === 'stats' ? (
        <StatsTab />
      ) : tab === 'pond' ? (
        <PondTab version={(snap?.coach?.wins.length ?? 0) * 10_000 + (snap?.coach?.coins ?? 0)} /* a spent coin = a new animal: reload */ />
      ) : tab === 'game' ? (
        <GamePage coins={snap?.coach?.coins ?? 0} />
      ) : tab === 'badges' ? (
        <BadgesTab />
      ) : tab === 'lazer' ? (
        <LazerView lazer={lazer} focusKey={lazerFocus} snap={snap} />
      ) : snap?.coach?.brk ? (
        <BreakQueue snap={snap} />
      ) : (
        <main className="queue" data-tour="queue">
          {snap?.coach && <AwayCard snap={snap} onPick={pick} />}
          {snap?.coach && <WinsStrip coach={snap.coach} />}
          <div className="search-row">
            <input
              ref={searchRef}
              className="search"
              placeholder="/  search — sessions + tasks"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <QuickAdd snap={snap} />
          </div>

          {q ? (
            <section>
              <h2>{view.results.length} found</h2>
              {view.results.map((e) => render(e))}
            </section>
          ) : (
            <>
              {/* 🎃 this week's trick, or last week's verdict (D-776, D-786): folded above the queue */}
              <TrickSection trick={snap?.trick} />
              <section>
                <h2 className="now-h">
                  Now {snap?.coach && <NowTicket coach={snap.coach} generatedAt={snap.generatedAt} now={now} />}
                  {/* 🌙 a quiet line, nothing else (D-381) */}
                  {snap?.pastBedtime && <span className="past-bed">🌙 past bedtime</span>}
                </h2>
                {view.now ? render(view.now, true) : <div className="empty">Nothing waiting on you. Suspicious. Enjoy it.</div>}
              </section>

              {/* the reminder cards, all in one list below Now, all the same look: 👻 while haunted (D-643), 🫧 loose ends (D-625), then 💧 🧘 💤 🎗️ 💡 */}
              {(!!snap?.ghost?.active || dumpShown || !!snap?.looseEnds?.length || (snap?.suggestions.length ?? 0) > 0) && (
                <section className="suggestions">
                  {snap?.ghost?.active && <GhostCard ghost={snap.ghost} now={now} />}
                  {dumpShown && <BrainDumpCard notes={snap?.brainDump ?? []} now={now} toast={toastFn} />}
                  {snap?.looseEnds && <LooseCards cards={snap.looseEnds} onShow={(id, title) => (view.doneToday.some((e) => e.id === id) ? openInQueue(id) : (setTab('queue'), setQuery(title)))} toast={toastFn} />}
                  {/* 📬 can be open before the first snapshot lands, so snap may still be null here */}
                  {snap?.suggestions.map((s) => (
                    <SuggestionCard key={s.id} s={s} />
                  ))}
                </section>
              )}

              {view.upNext.length > 0 && (
                <section>
                  <h2>Up next</h2>
                  {view.upNext.map((e) => render(e))}
                </section>
              )}

              {view.quiet.length > 0 && (
                <Fold label={`${view.quiet.length} quiet`} open={fold.quiet} toggle={() => setFold((f) => ({ ...f, quiet: !f.quiet }))}>
                  {view.quiet.map((e) => render(e))}
                </Fold>
              )}

              {view.blocked.length > 0 && (
                <section className="blocked-group">
                  <h2 title="Each waits on a 🚧 step before it can start. They come back to the queue by themselves when it clears.">🚧 Blocked</h2>
                  {view.blocked.map((e) => render(e))}
                </section>
              )}

              {view.running.length > 0 && (
                <section>
                  <h2>Running</h2>
                  <div className="chips">
                    {/* line 1 = the chat's name like every card; line 2 = the workspace, 🦊 Face on tab, 🌀 (a running session has no card to hold them) */}
                    {view.running.map((s) => (
                      <div
                        key={s.id}
                        id={`s-${s.id}`}
                        role="button"
                        tabIndex={0}
                        className={`chip run-chip ${selected === s.id ? 'sel' : ''} ${s.spinning ? 'spinning' : ''}`}
                        style={tint(s)}
                        title={s.lastPrompt ? `› ${s.lastPrompt}` : undefined}
                        onClick={() => jump(s.id)}
                        onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && jump(s.id)}
                      >
                        <span className="emoji">{s.animal.emoji}</span>
                        <span className="run-lines">
                          <span className="run-name">
                            {s.animal.name} · {s.title || s.folder}
                            <span className="muted"> · {ago(s.stateSince, now)}</span>
                            {s.sharesRepoWith && <span className="warn-dot" title={sharesText(s, byId)}> ⚠️</span>}
                          </span>
                          {(s.title || !s.tabFace || s.spinning || s.redoxRun) && (
                            <span className="run-sub">
                              {s.title && <span className="muted">{s.folder}</span>}
                              {!s.tabFace && (
                                <button
                                  className="run-face"
                                  title={`Put ${s.animal.emoji} in front of this chat's name in VSCode`}
                                  onClick={(e) => (e.stopPropagation(), post('/api/tabface', { id: s.id }).then((r) => toastFn(r.message ?? 'Done', r.ok ? 'ok' : 'warn')))}
                                >
                                  {s.animal.emoji} Face on tab
                                </button>
                              )}
                              {s.spinning && <SpinChip s={s.spinning} now={now} />}
                              {s.redoxRun && <RunLabelLink r={s.redoxRun} />}
                            </span>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {view.doneToday.length > 0 && (
                <Fold
                  label={`✅ ${view.doneToday.length} done today`}
                  open={fold.doneToday}
                  toggle={() => setFold((f) => ({ ...f, doneToday: !f.doneToday }))}
                  extra={<DeleteAll tasks={view.doneToday.flatMap((e) => (e.kind === 'task' ? [e.t] : []))} onDelete={deleteTasks} />}
                >
                  {view.doneToday.map((e) => render(e))}
                </Fold>
              )}

              <Fold label={`${view.ended.length} ended`} open={fold.ended} toggle={() => setFold((f) => ({ ...f, ended: !f.ended }))}>
                {view.ended.slice(0, 50).map((e) => render(e))}
                {view.ended.length > 50 && <div className="muted small">Older ones: use search.</div>}
              </Fold>

              {view.archived.length > 0 && (
                <Fold
                  label={`${view.archived.length} archived`}
                  open={fold.archived}
                  toggle={() => setFold((f) => ({ ...f, archived: !f.archived }))}
                  extra={<DeleteAll tasks={view.archived.flatMap((e) => (e.kind === 'task' ? [e.t] : []))} onDelete={deleteTasks} />}
                >
                  {view.archived.slice(0, 50).map((e) => render(e))}
                </Fold>
              )}
            </>
          )}
        </main>
      )}

      <footer className="keys" ref={footRef}>
        <div className="foot-row">
        {snap?.moma && (
          <div className="moma-line">
            🛸 {snap.moma.runsToday} runs · ${snap.moma.costToday.toFixed(3)} today
            {` · ${nextRunText(snap.moma, now)}`}
            {/* ⚖️ the mirror (D-173): who you actually follow, last 7 days */}
            {snap.moma.followN ? ' · you follow ' : ' · crew: no follows yet'}
            {snap.moma.followN
              ? (Object.keys(MINDS) as (keyof typeof MINDS)[])
                  .sort((a, b) => (snap.moma.followed?.[b] ?? 0) - (snap.moma.followed?.[a] ?? 0))
                  .map((m) => `${MINDS[m].emoji} ${Math.round((snap.moma.followed?.[m] ?? 0) * 100)}%`)
                  .join(' · ')
              : ''}
            {snap.moma.lastError && !snap.moma.pausedReason && <span className="err-text"> · ⚠️ {snap.moma.lastError}</span>}
          </div>
        )}
        <div className="foot-status">
          {snap && <UsageLine usage={snap.usage} settings={snap.settings} now={now} />}
          {snap?.hooks && <HookStatus hooks={snap.hooks} now={now} />}
          <span>{snap ? `${live} live · ${sessions.length - live} ended` : 'connecting…'}</span>
        </div>
        </div>
        <div className="key-help">
          <KeyHelp tab={tab} sel={tab === 'queue' ? (entryById.get(selected ?? '') ?? (view.now ? view.now : undefined)) : undefined} />
        </div>
      </footer>

      {tour !== null && <Tour start={tour} onTab={setTab} onEnd={endTour} />}
      {tour !== null && <div className="demo-pill">🎭 Demo data · your real queue is safe and comes back after the tour</div>}
      {setup && tour === null && (setupOpen || setup.firstRun) && (
        <SetupCard
          setup={setup}
          setSetup={setSetup}
          first={setup.firstRun && !setupOpen}
          onTour={() => startTour(0)}
          onClose={() => (setSetupOpen(false), introDone())}
        />
      )}
      <PairPrompt />
      {confirm && (
        <div className="confirm-wrap" onClick={() => setConfirm(null)}>
          <div className="confirm-box" role="alertdialog" aria-label="Are you sure?" onClick={(e) => e.stopPropagation()}>
            <b>Are you sure?</b>
            <div>{confirm.text}</div>
            <div className="confirm-buttons">
              <button className="btn danger-btn" autoFocus onClick={() => (confirm.yes(), setConfirm(null))}>
                Yes <kbd>Shift+Y</kbd>
              </button>
              <button className="btn" onClick={() => setConfirm(null)}>
                No <kbd>N</kbd>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 🧱 everything that floats, stacked bottom-right: nothing covers anything else (D-431, D-474) */}
      <div className="float-stack">
      {snap?.coach && <BreakTicket coach={snap.coach} now={now} />}
      {snap && <NapCard naps={snap.settings.naps} warnMin={snap.settings.napWarnMin} now={now} tasks={snap.tasks} />}
      {snap?.coach && <TicketToast coach={snap.coach} />}
      {toast && (
        <div className={`toast ${toast.kind}`}>
          <span>{toast.text}</span>
          {toast.retryId && (
            <button
              onClick={() => {
                const { retryId, retryPrompt } = toast;
                setToast(null);
                jump(retryId!, { force: true, prompt: retryPrompt });
              }}
            >
              Open anyway
            </button>
          )}
          {toast.undo && (
            <button
              onClick={() => {
                toast.undo!();
                setToast({ text: '↩ Back where it was.', kind: 'ok' });
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
      {/* ⛱️ on a day off, this is the whole thing: nothing else changes (D-394, D-430) */}
      {snap?.daysOff?.includes(new Date().toLocaleDateString('en-CA')) && (
        <div className="dayoff-chip" title="You're off today. The queue still works if you want it.">
          ⛱️ Day off
          <NavLink className="btn" title="Open the Calendar" href={href('calendar')} onGo={() => setTab('calendar')}>
            📅
          </NavLink>
        </div>
      )}
      </div>
    </div>
    </PickCtx.Provider>
  );
}

// ---- pieces ----------------------------------------------------------------
function Fold({ label, open, toggle, extra, children }: { label: string; open: boolean; toggle: () => void; extra?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="fold-row">
        <button className="fold" onClick={toggle}>
          {open ? '▾' : '▸'} {label}
        </button>
        {open && extra}
      </div>
      {open && children}
    </section>
  );
}

/** "🗑 delete these" on a fold — tasks only; sessions are never deleted. */
function DeleteAll({ tasks, onDelete }: { tasks: TaskView[]; onDelete: (t: TaskView[]) => void }) {
  if (!tasks.length) return null;
  return (
    <button className="link danger" title="Deletes tasks only — sessions in this list stay. [Undo] for 8 s." onClick={() => onDelete(tasks)}>
      🗑 delete {tasks.length === 1 ? 'this task' : `these ${tasks.length} tasks`}
    </button>
  );
}

function sharesText(s: SessionView, byId: Map<string, SessionView>): string {
  const names = (s.sharesRepoWith ?? []).map((id) => byId.get(id)).filter(Boolean).map((o) => `${o!.animal.emoji} ${o!.animal.name}`);
  return `shares git repo with ${names.join(', ')} (working)`;
}

interface ItemProps {
  s: SessionView;
  big?: boolean;
  now: number;
  selected: string | null;
  busy: string | null;
  editing: Editing;
  byId: Map<string, SessionView>;
  actions: {
    jump: (id: string, opts?: { force?: boolean; prompt?: string }) => void;
    unarchive: (id: string) => void;
    priority: (id: string, p: number) => void;
    seen: (id: string) => void;
    ledger: (id: string, focusMin: number) => void;
    edit: (e: Editing) => void;
  };
  onSelect: (id: string | null) => void;
  onQuorum: (id: string) => void;
  tasks: TaskView[]; // 📦 for the task picker
  toast: (text: string, kind?: 'ok' | 'warn' | 'err') => void;
  allTags: Tag[]; // 🏷️ every tag, for the row + the picker
}

function Item({ s, big, now, selected, busy, editing, byId, actions, onSelect, onQuorum, tasks, toast, allTags }: ItemProps) {
  const st = STATE[s.state];
  const ed = editing?.id === s.id ? editing.kind : null;
  const { folded, fold, unfold } = useFold(() => (ed && actions.edit(null), selected === s.id && onSelect(null)));
  const ended = s.state === 'ended';
  const island = islandOf(s);
  // the recap (Moma) beats the raw last message; a permission prompt beats both
  const detail = s.needsYou ?? ((!s.recap || s.recap.old) && s.state === 'done' && s.lastReply ? `Claude: ${s.lastReply}` : undefined); // an old recap: Claude's newer reply says more
  // one-line "what needs you" for rows: Claude's ask → recap headline → Moma's reason
  const gist0 = island ? `🏝️ nothing for you · ${s.recap!.lines[0] ?? ''}` : s.recap?.needsFromYou ? `👉 ${s.recap.needsFromYou}` : (s.recap?.lines[0] ?? (s.moma ? `🛸 ${s.moma.why}` : undefined));
  const gist = gist0 && s.recap?.old && gist0 !== (s.moma ? `🛸 ${s.moma.why}` : undefined) ? `⚠️ ${gist0}` : gist0;
  const recapBlock = s.recap && (
    <div className={`recap ${s.state} ${s.recap.fresh ? 'fresh' : ''} ${s.recap.old ? 'old' : ''}`}>
      {s.recap.old && (
        <div className="recap-old">
          ⚠️ Out of date: new messages since this recap
          {s.recapping ? (
            <span className="muted">· recapping…</span>
          ) : s.recapStale ? (
            <button className="btn mini" title="Ask Moma for a fresh recap now" onClick={(e) => (e.stopPropagation(), post('/api/session/recap', { id: s.id }))}>
              🌰 Recap now
            </button>
          ) : (
            s.state === 'working' && <span className="muted">· Claude is still working</span>
          )}
        </div>
      )}
      <div className="recap-head">
        🛸 🌰 {s.recap.old ? 'Where it stood' : s.recap.fresh ? 'Since you looked' : 'Where it stands'}
        {s.recap.doneness === 'done' && <span className="done-hint"> · looks done — archive it in VSCode?</span>}
        {island && <span className="island-hint"> · 🏝️ nothing for you</span>}
        {s.recap.doneness === 'stuck' && <span className="stuck-hint"> · looks stuck</span>}
      </div>
      <ul>
        {s.recap.lines.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
      {s.recap.needsFromYou && <div className="needs">👉 {s.recap.needsFromYou}</div>}
    </div>
  );
  const agents = s.agents ?? [];
  const running = agents.filter((a) => !a.finished).length;

  // one list, two looks: labelled buttons on the Now card, round icon buttons on rows
  const buttons: ActionButton[] = [
    { icon: busy === s.id ? '…' : ended ? '↻' : '⏎', label: ended ? 'Resume' : 'Jump', key: 'Enter', onClick: () => actions.jump(s.id), disabled: busy === s.id },
    // 💬 one box, two ways out: 📋 Copy (copy + jump, paste in VSCode) or 📨 Send (straight in, you stay here)
    ...(!ended ? [{ icon: '💬', label: 'Reply', key: 'R', onClick: () => actions.edit(ed === 'prefill' ? null : { id: s.id, kind: 'prefill' }) }] : []),
    ...(s.state === 'done' ? [{ icon: '✓', label: 'Seen', key: 'Alt+S', onClick: () => actions.seen(s.id) }] : []),
    // 🌰 her recap isn't current (none yet, or new messages since): she makes one now, even while she's off (D-566, D-569)
    ...(s.recapStale || s.recapping
      ? [{ icon: s.recapping ? '…' : '🌰', label: s.recapping ? 'Recapping…' : 'Request recap', key: '', disabled: !!s.recapping, onClick: () => post('/api/session/recap', { id: s.id }) }]
      : []),
    // 🦊 put the animal in front of the VSCode tab name — only when you ask (D-187)
    ...(!s.tabFace && !s.archived ? [{ icon: s.animal.emoji, label: 'Face on tab', key: '', onClick: () => post('/api/tabface', { id: s.id }).then((r) => toast(r.message ?? 'Done', r.ok ? 'ok' : 'warn')) }] : []),
    // 📦 no task yet → link one here (a linked session changes it from its task line instead)
    ...(!s.task && !s.archived ? [{ icon: '📝', label: 'Add to task', key: '', onClick: () => actions.edit(ed === 'link' ? null : { id: s.id, kind: 'link' }) }] : []),
    // 🌱 new to me → Moma adds learning time (D-272) · 🧶 stuck → Lazer asks small questions (D-273)
    ...(!s.archived && !ended
      ? [
          { icon: '🌱', label: s.learning ? 'Not new to me' : 'New to me', key: '', onClick: () => post('/api/session/learning', { id: s.id, on: !s.learning }) },
          { icon: '🧶', label: 'Untangle', key: '', onClick: () => (untangleWith(s.animal.name.toLowerCase()), emit({ type: 'untangle:asked', id: s.id })), tour: big ? 'untangle' : undefined },
          { icon: '💘', label: 'Make it interesting', key: '', onClick: () => (interestingWith(s.animal.name.toLowerCase()), emit({ type: 'interesting:asked', id: s.id })) }, // 💘 D-777
          ...feelButtons(s.feel, (feel) => post('/api/session/feel', { id: s.id, feel })), // 🥪 D-774
        ]
      : []),
    // no Archive here: sessions are archived in VSCode (it counts as a win). Old ones archived here can still come back.
    ...(s.archived && s.archived.source !== 'vscode' ? [{ icon: '↩', label: 'Unarchive', key: 'Alt+A', onClick: () => actions.unarchive(s.id) }] : []),
  ];

  const tagRow = <TagRow own={s.tags} fromTask={s.taskTags} tags={allTags} editing={ed === 'tags'} onEdit={() => actions.edit(ed === 'tags' ? null : { id: s.id, kind: 'tags' })} onSet={(ids) => tagApi.set(s.id, ids)} />;

  return (
    <div
      id={`s-${s.id}`}
      data-tour={big ? 'now' : undefined}
      className={`${big ? 'card now pulse' : 'row'} ${s.state} ${s.spinning ? 'spinning' : ''} ${s.archived ? 'is-archived' : ''} ${selected === s.id ? 'sel' : ''} ${folded ? 'folded' : ''}`}
      style={tint(s)}
      onClick={() => onSelect(s.id)}
      onDoubleClick={(e) => !big && !(e.target as Element).closest('button, a, input, select, textarea, [role="button"]') && actions.jump(s.id)} // a button's own double-click isn't a jump
      onMouseLeave={unfold}
    >
      <div className="item-head">
        <span className={big ? 'halo' : 'emoji'}><span className="glyph">{s.animal.emoji}</span></span>
        <div className="who">
          {/* line 1 = who + what it's about; the workspace + branch are the quieter line 2 */}
          <div className="name" title={s.title}>
            {s.animal.name} · {s.title || s.folder}
          </div>
          {(s.title || s.gitBranch) && (
            <div className="title">
              {s.title && s.folder}
              {s.gitBranch && <span className="branch">⎇ {s.gitBranch}</span>}
            </div>
          )}
        </div>
        {s.capped ? (
          // ⛽ the usage limit stopped it: soft like 🟢 Done, its own colour (D-1092, D-1099)
          <span className="badge capped" title={`The ${s.capped.which ?? 'usage'} limit stopped it ${ago(s.capped.at, now)} ago.${s.capped.guessed ? ' The reset time is a guess (the 5-hour window’s).' : ''}`}>
            {CAP_WORD} · {resetWords(s.capped, now)}
          </span>
        ) : (
          <span className={`badge ${island ? 'idle' : s.state}`} title={island ? 'Claude finished. Its last message only offers something unrelated, so nothing waits on you.' : undefined}>
            {island ? '🏝️ nothing for you' : `${st.icon} ${st.word}`}
            {(s.bgJobs ?? 0) > 1 ? `s (${s.bgJobs})` : ''}
            {s.stateSince ? ` · ${ago(s.stateSince, now)}` : ''}
          </span>
        )}
        {s.learning && !ended && !s.archived && <span className="new-to-me" title="New to you: Moma adds time to learn it first">🌱 new</span>}
        {!ended && !s.archived && <Effort s={s} />}
        {!ended && !s.archived && <ScoreBadge s={s} />}
        {!ended && !s.archived && (
          <button className="prio" title="Your priority (hotkey P to edit, +/− to nudge)" onClick={(e) => (e.stopPropagation(), actions.edit({ id: s.id, kind: 'priority' }))}>
            {s.priority}
          </button>
        )}
      </div>
      {s.feel && !ended && !s.archived && (
        <div className="item-chips">
          <FeelChip feel={s.feel} />
        </div>
      )}

      {s.spinning && (
        <div className="spin-line">
          <SpinChip s={s.spinning} now={now} />
        </div>
      )}
      {s.redoxRun && !ended && (
        <div className="spin-line">
          <RunLabelLink r={s.redoxRun} />
        </div>
      )}
      {s.capped && <CapLine s={s} now={now} toast={toast} onPrefill={() => actions.jump(s.id, { prompt: 'continue' })} />}
      {s.scheduled && <LaterLines s={s} toast={toast} />}
      {/* 📦 its ONE task (D-136), its own line above the summary: click = change / unlink. Closed task → greyed, no deadline (D-140) */}
      {s.task && (
        <div className="task-line">
          <button
            className={`task-chip ${s.task.closed ? 'closed' : 'on'}`}
            title={s.task.closed ? 'Its task is finished — click to show it in the queue' : 'This session works on this task (it gets its deadline). Click to show the task.'}
            onClick={(e) => (e.stopPropagation(), onSelect(s.task!.id))} // → the task's own card in the queue
          >
            {/* ⏳ hover the deadline: time left + Moma's start-by (D-271) */}
            📝 {s.task.closed ? '✓ ' : ''}
            {s.task.title}
            {!s.task.closed && s.task.due && (
              <span className="muted" title={dueTip(s.task.due, now, s.task)}>
                {' '}
                · ⏰ {new Date(s.task.due).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} {hhmm(s.task.due)}
              </span>
            )}
          </button>
          <button
            className={`task-edit ${ed === 'link' ? 'on' : ''}`}
            title="Change this session's task (or unlink it)"
            onClick={(e) => (e.stopPropagation(), actions.edit(ed === 'link' ? null : { id: s.id, kind: 'link' }))}
          >
            ✎
          </button>
        </div>
      )}
      {s.moma?.crewPick && !big && <div className="pick">🛸 The crew's pick ({s.moma.pickedBy.length}/{Object.keys(MINDS).length} minds)</div>}
      {/* rows: ONE line of "what needs you"; the full recap opens with the hover panel */}
      {big ? detail && <div className={`detail ${s.state}`}>{detail}</div> : (detail ?? gist) && <div className={`gist ${s.state}`}>{detail ?? gist}</div>}
      {big && recapBlock}
      {big && s.moma?.debate && <DebateToggle id={s.id} lines={s.moma.debate} />}
      {s.lastPrompt && <div className={big ? 'prompt' : 'prompt small'}>› {s.lastPrompt}</div>}
      {/* 📍 a session's own checkpoint note (D-413): always on the NOW card, on rows once it has one */}
      {(big || s.leftOff) && !s.archived && <CheckpointNote id={s.id} text={s.leftOff} onSave={(text) => post('/api/session/note', { id: s.id, text })} />}
      {s.sharesRepoWith && <div className="shares">⚠️ {sharesText(s, byId)}</div>}
      {agents.length > 0 && (
        <NavLink className="agents-chip" title="Open in [⚖️ Quorum] (hotkey Q)" stop href={itemHref(s, 'quorum')} onGo={() => onQuorum(s.id)}>
          🤖 {agents.slice(-6).map((a) => a.activity).join('')} {agents.length} agent{agents.length > 1 ? 's' : ''}
          {running > 0 ? ` · ${running} running` : ''}
        </NavLink>
      )}
      {s.archived && (
        <div className="muted small">
          📦{' '}
          {s.archived.source === 'vscode'
            ? 'archived in VSCode — unarchive it there'
            : `archived ${ago(s.archived.at, now)} ago · ${s.archived.reason}`}
          {s.ledger && (
            <button
              className="ledger"
              title="Time it took: your first prompt → archived. [(auto)] = the part inside your work hours. Click to fix."
              onClick={(e) => (e.stopPropagation(), actions.edit({ id: s.id, kind: 'ledger' }))}
            >
              ⏱ {hhmm(s.ledger.start)} → {hhmm(s.ledger.end)} · {dur(s.ledger.focusMin)}
              {s.ledger.edited ? ' ✎' : ' (auto) ✎'}
            </button>
          )}
        </div>
      )}

      {/* 🏷️ its tags at the bottom, above the buttons (D-248); rows show them when they open */}
      {big && tagRow}
      {/* same buttons as the Now card; on rows the panel grows open smoothly on hover and they fade in */}
      {big && !!s.worklogs && <WorkLogToggle id={s.id} count={s.worklogs} />}
      {big && <HistoryToggle id={s.id} />}
      <ActionPanel buttons={buttons} big={big} onFold={fold}>
        {recapBlock}
        {s.moma?.debate && <DebateToggle id={s.id} lines={s.moma.debate} />}
        {!!s.worklogs && <WorkLogToggle id={s.id} count={s.worklogs} />}
        <HistoryToggle id={s.id} />
        {tagRow}
      </ActionPanel>

      {ed === 'prefill' && (
        <MessageBox
          s={s}
          onLater={
            ended
              ? undefined
              : (text, at) =>
                  void post('/api/schedule', { id: s.id, op: 'add', text, at }).then(
                    (r) => (toast(r.message ?? r.error ?? 'Didn’t work', r.ok ? 'ok' : 'warn'), r.ok && actions.edit(null)),
                    () => toast('Not saved: the VS-Stagent server is not reachable. Is it running?', 'err'),
                  )
          }
          onCopy={(text) => (actions.edit(null), actions.jump(s.id, { prompt: text }))}
          onSend={
            ended
              ? undefined
              : (text) =>
                  post('/api/send', { id: s.id, text }).then(
                    (r) => {
                      toast(r.message ?? r.error ?? (r.ok ? 'Sent' : 'Not sent'), r.ok ? 'ok' : 'warn');
                      if (r.ok) actions.edit(null);
                    },
                    () => toast('Not sent: the VS-Stagent server is not reachable. Is it running?', 'err'),
                  )
          }
        />
      )}
      {ed === 'priority' && <PriorityBox value={s.priority} onSave={(p) => actions.priority(s.id, p)} />}
      {ed === 'link' && <TaskPicker s={s} tasks={tasks} toast={toast} onClose={() => actions.edit(null)} />}
      {ed === 'ledger' && s.ledger && <LedgerBox value={s.ledger.focusMin} auto={s.ledger.focusMinAuto} onSave={(m) => actions.ledger(s.id, m)} />}
    </div>
  );
}

/** ⛽ Capped: one line, one button (D-1102): [▶ Auto continue] · [▶ Continue] · "Continue at 3:46pm" [✕] (no ▶: it's not a button) · 💬 Prefill */
function CapLine({ s, now, toast, onPrefill }: { s: SessionView; now: number; toast: ItemProps['toast']; onPrefill: () => void }) {
  const c = s.capped!;
  const { text, button } = capLine(c, now);
  const act = (op: 'auto' | 'cancel') => (e: React.MouseEvent) => {
    e.stopPropagation();
    post('/api/capped', { id: s.id, op }).then(
      (r) => toast(r.message ?? (r.ok ? 'OK' : 'Didn’t work'), r.ok ? 'ok' : 'warn'),
      () => toast('The VS-Stagent server is not reachable. Is it running?', 'err'),
    );
  };
  return (
    <div className="cap-line" onClick={(e) => e.stopPropagation()}>
      {text && <span className="muted small">{text}</span>}
      {button === 'auto' && (
        <button className="btn small" title={`At the reset (+1 min), VS-Stagent types “continue” into this session, unless it already went on by itself. Again if it gets capped again, up to 3 in a row.`} onClick={act('auto')}>
          ▶ Auto continue
        </button>
      )}
      {button === 'now' && (
        <button className="btn small" title="The limit has reset: “continue” goes into this session now" onClick={act('auto')}>
          ▶ Continue
        </button>
      )}
      {button === 'cancel' && (
        <button className="btn mini" title="Cancel Auto continue" aria-label="Cancel Auto continue" onClick={act('cancel')}>
          ✕
        </button>
      )}
      {button === 'prefill' && (
        <button className="btn small" title="Reopens the session in VSCode with “continue” typed in its box: press Enter" onClick={(e) => (e.stopPropagation(), onPrefill())}>
          💬 Prefill
        </button>
      )}
      {c.streak > 0 && <span className="muted small" title="Auto continues in a row (it stops at 3 and waits for you)">auto {c.streak}/3</span>}
    </div>
  );
}

/** 💬 Your next message for a session. 📋 Copy = copy it + jump (Ctrl+V in VSCode); 📨 Send = straight into the running session. */
function MessageBox({ s, onCopy, onSend, onLater }: { s: SessionView; onCopy: (text: string) => void; onSend?: (text: string) => Promise<unknown>; onLater?: (text: string, at: number | 'reset') => void }) {
  const [later, setLater] = useState(false); // ⏰
  const [laterAt, setLaterAt] = useState(0);
  // a draft only while it's newer than your last message to this session — once you've talked, it's stale (and the server drops it on Copy / Send)
  const draft = s.draft ?? (s.recap?.draft && s.recap.at > (s.lastUserAt ?? 0) ? s.recap.draft : undefined);
  const [text, setText] = useState(draft ?? '');
  const [sending, setSending] = useState(false); // 📨 never a silent Enter
  const [confirm, setConfirm] = useState(false); // 📨 one "are you sure": VSCode won't show it (D-190)
  const send = async () => {
    setConfirm(false);
    if (!onSend || sending || !text.trim()) return;
    setSending(true);
    try {
      await onSend(text);
    } finally {
      setSending(false);
    }
  };
  const copy = () => text.trim() && onCopy(text);
  return (
    <div className="editor msg-box" onClick={(e) => e.stopPropagation()}>
      {sending ? <span className="muted small">📨 Sending to {s.animal.emoji} {s.animal.name}…</span> : draft && <span className="muted small">🛸 Moma's draft. Edit it or replace it.</span>}
      <textarea
        disabled={sending}
        onFocus={(e) => e.target.select()}
        autoFocus
        rows={3}
        placeholder={`Message for ${s.animal.name}… then click [📋 Copy]${onSend ? ' or [📨 Send]' : ''}`}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="msg-actions">
        {onSend && (
          <span className="muted small msg-warn">
            ⚠️ [📨 Send]: Claude gets it and answers in VSCode, but VSCode doesn't show your message itself (Claude hides messages that come in this way).
          </span>
        )}
        <button className="btn small" disabled={sending || !text.trim()} title="Copies it and jumps to the session. In VSCode: Ctrl+V, then Enter. Your message shows there as normal." onClick={copy}>
          📋 Copy
        </button>
        {onLater && (
          <button className="btn small" aria-expanded={later} disabled={sending || (!later && !text.trim())} title="VS-Stagent sends it at the time you pick, no tokens needed until then" onClick={() => (setLaterAt(Math.ceil((Date.now() + 3_600_000) / 300_000) * 300_000), setLater(!later))}>
            {later ? '← Not later' : '⏰ Send later'}
          </button>
        )}
        {onSend && !later && (
          <span className="send-wrap">
            <button className="btn small" disabled={sending || !text.trim()} title="Straight into the running session. You stay here." onClick={() => setConfirm(!confirm)}>
              {sending ? 'Sending…' : '📨 Send'}
            </button>
            {confirm && (
              <span className="send-confirm" role="alertdialog" aria-label="Send without seeing it in VSCode?" onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setConfirm(false))}>
                <b>You won't see this message in VSCode.</b>
                <span className="small muted">
                  {s.animal.emoji} {s.animal.name} gets it and answers there, but your words won't show in its chat. Want them visible? Use [📋 Copy].
                </span>
                <span className="send-confirm-btns">
                  <button className="btn small" onClick={() => setConfirm(false)}>
                    Cancel
                  </button>
                  <button className="btn small" autoFocus onClick={() => void send()}>
                    📨 Send anyway
                  </button>
                </span>
              </span>
            )}
          </span>
        )}
      </div>
      {later && onLater && !!text.trim() && (
        <div className="msg-later">
          <button className="btn small" onClick={() => onLater(text, 'reset')}>
            ⛽ When the limit resets{s.resetAt ? ` (${when(s.resetAt)})` : ''}
          </button>
          <span className="muted small">or at</span>
          <DateTimeField value={laterAt} onChange={setLaterAt} />
          <button className="btn small" disabled={laterAt <= Date.now()} onClick={() => onLater(text, laterAt)}>
            {laterAt > Date.now() ? `⏰ Send at ${when(laterAt)}` : 'That time is over'}
          </button>
          <span className="muted small">Keep the PC awake and the session’s tab open.</span>
        </div>
      )}
    </div>
  );
}

/** ⏰ messages that go into this session later (D-1186): when, the words, [📨 Send now] [✕] */
function LaterLines({ s, toast }: { s: SessionView; toast: ItemProps['toast'] }) {
  const act = (op: 'now' | 'cancel', messageId: string) => (e: React.MouseEvent) => {
    e.stopPropagation();
    post('/api/schedule', { id: s.id, op, messageId }).then(
      (r) => toast(r.message ?? (r.ok ? 'OK' : 'Didn’t work'), r.ok ? 'ok' : 'warn'),
      () => toast('The VS-Stagent server is not reachable. Is it running?', 'err'),
    );
  };
  return (
    <>
      {s.scheduled!.map((message) => (
        <div key={message.id} className="cap-line" onClick={(e) => e.stopPropagation()}>
          <span className="muted small later-words" title={message.text}>
            ⏰ {message.missed ? `Not sent at ${when(message.at)} (${message.missed === 'tab-closed' ? 'its tab was closed' : message.missed})` : `Goes in at ${when(message.at)}`}: “{message.text}”
          </span>
          <button className="btn mini" onClick={act('now', message.id)}>
            📨 Send now
          </button>
          <button className="btn mini" title="Cancel this message" aria-label="Cancel this message" onClick={act('cancel', message.id)}>
            ✕
          </button>
        </div>
      ))}
    </>
  );
}

/** Header: auto Moma on/off. No "run now" button — talking to the crew (🎤, N) is the manual trigger (D-120). */
function MomaSwitch({ status, onToggle }: { status: Snapshot['moma']; onToggle: (on: boolean) => void }) {
  const thinking = status.state === 'running';
  return (
    <span className={`moma-switch ${status.auto ? 'on' : 'off'} ${thinking ? 'thinking' : ''}`}>
      <label title={'On: Moma re-scores + recaps by herself when things change (max once per 5 min).\nOff: only when you talk to the crew (hotkey N) — saves tokens.'}>
        <input type="checkbox" checked={status.auto} onChange={(e) => onToggle(e.target.checked)} />
        <span className="knob" />
        <span className="ufo glyph">🛸</span>
        <span className="fit-2"> Moma</span>
      </label>
      {/* 💤 she switched herself off while the page sat idle 2 h (D-132) → remind you, one click */}
      {status.sleptAt && !status.auto && (
        <span className="sleep-bubble" role="status">
          <span>
            💤 I switched myself off at <b>{hhmm(status.sleptAt)}</b> — nobody was looking at the page for 2 h. Back on?
          </span>
          <span className="sleep-actions">
            <button className="btn" onClick={() => onToggle(true)}>
              🛸 Back on
            </button>
            <button className="btn" title="Keep her off — she still answers when you talk to the crew (hotkey N)" onClick={() => onToggle(false)}>
              Keep off
            </button>
          </span>
        </span>
      )}
    </span>
  );
}

/** 🎯 steering notes: Moma reads them every run; "… until 15:00" expires by itself. */
function Steering({ notes, onAdd, onRemove }: { notes: Snapshot['steering']; onAdd: (t: string) => void; onRemove: (id: string) => void }) {
  const [text, setText] = useState('');
  return (
    <div className="steering" data-tour="steer">
      {notes.map((n) => (
        <span key={n.id} className="note">
          🎯 {n.text}
          {n.until && <span className="muted"> · until {hhmm(n.until)}</span>}
          <button className="danger" title="Remove" onClick={() => onRemove(n.id)}>
            ✕
          </button>
        </span>
      ))}
      <input
        className="note-input"
        placeholder={notes.length ? '+ note' : '🎯 steer Moma: "backend work first until 15:00"'}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && text.trim()) (onAdd(text.trim()), setText(''));
        }}
      />
    </div>
  );
}

/**
 * ⌨️ Only the keys that work right now (D-332), grouped like the page (D-335): global │ move │ the selected item's
 * actions in card order. A key that isn't shown doesn't fire either (D-336).
 */
function KeyHelp({ tab, sel }: { tab: string; sel?: Entry }) {
  const k = (key: string, what: string) => (
    <span key={key + what} className="kh">
      <kbd>{key}</kbd> {what}
    </span>
  );
  const global = [k('1–6', 'tabs (Alt+ while typing)'), k('/', 'search'), k('F', 'lens'), k('T', 'new task'), k('N', 'talk to the crew'), k('I', 'ghost'), k('B', 'brain dump')];
  if (tab === 'lazer') return <>{[k('1–6', 'tabs (Alt+1–6 while typing)'), k('Esc', 'stop'), k('/', 'skills'), k('@', 'items')]}</>;
  if (tab === 'retrox') return <>{[k('1–6', 'tabs (Alt+1–6 while typing)'), k('↑↓ Enter', 'pick'), k('Esc', 'stop')]}</>;
  if (tab !== 'queue') return <>{[k('1–6', 'tabs (Alt+ while typing)'), k('?', 'help')]}</>;
  const item: ReactNode[] = [];
  if (sel?.kind === 'task') {
    const t = sel.t;
    if (t.links?.length) item.push(k('Enter', 'open link'), ...(t.links.length > 1 ? [k('L', 'next link')] : []));
    item.push(k('E', 'edit'));
    if (t.state !== 'done') item.push(k('Space', t.state === 'doing' ? 'pause' : 'start'), k('Alt+D', 'done'));
    item.push(k('Alt+A', t.archived ? 'unarchive' : 'archive'), k('P', 'priority'), k('+/−', '±10'), k('Alt+Del', 'delete'));
  } else if (sel?.kind === 'session') {
    const s = sel.s;
    item.push(k('Enter', s.state === 'ended' ? 'resume' : 'jump'));
    if (s.state !== 'ended') item.push(k('R', 'reply'));
    if (s.state === 'done') item.push(k('Alt+S', 'seen'));
    if (s.archived && s.archived.source !== 'vscode') item.push(k('Alt+A', 'unarchive'));
    item.push(k('P', 'priority'), k('+/−', '±10'));
  }
  return (
    <>
      {global}
      <span className="kh-sep">│</span>
      {k('J/K ↑↓', 'move')}
      {item.length > 0 && <span className="kh-sep">│</span>}
      {item}
    </>
  );
}
