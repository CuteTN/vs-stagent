import './migrate.ts'; // FIRST: moves your data out of the app folder before anything reads it (D-198)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { handleHook } from './hooks.ts';
import { extensionView, setExtension } from './extensionInstall.ts';
import { connectWindow, goToSession, isBrowser, vscodeBroadcast, windowSays } from './vscodeWindows.ts';
import { editFocus } from './ledger.ts';
import { openLocal, openTarget } from './open.ts';
import { homeOf, uploadPath, type ChatWho } from './chatKit.ts';
import { badDueText, createTask, emitPrioritySet, deleteTasks, lastRefusal, linkAction, nextBlockerAt, restoreTasks, sessionStartedWork, setSessionNote, setSessionTask, subtaskOp, suggestionAction, taskAction, updateTask } from './tasks.ts';
import { itemHistory, pruneAudit } from './audit.ts';
import { readInputs } from './inputLog.ts';
import { importDaysOff, parseDays, setDaysOff } from './daysoff.ts';
import { nudgeAction } from './nudges.ts';
import { addReminder, editReminder, noteBedtime, removeReminder } from './reminders.ts';
import { initMoma, lensSwitched, momaStatus, onSnapshot, pageSeen, queueRecap, requestRecap, runScoring, say, setAuto, setMuted, touch, userChose, stopMoma } from './moma.ts';
import { activeLens, allTags, createTag, deleteLens, deleteTag, editTag, exprText, findLens, isHidden, lensPreview, lensView, maskWins, ownTags, saveLens, setItemTags, setLensByName, switchLens, tagIdsFor, tagNames } from './lens.ts';
import { findTag } from '../shared/tags.ts';
import { answerLazerQuestion, answerPermission, initLazer, interruptLazer, lazerState, newChat, onLazerChange, restartLazer, sendToLazer, setLazerOptions } from './lazer.ts';
import { applySettings, cleanSettings } from '../shared/settings.ts';
import { blockerRef, expandMentions, lazerDone, lazerItem, lazerQueue, lazerSearch, lazerTags } from './lazerApi.ts';
import { expandSkillMentions, listSkills, retroxSkills } from './skills.ts';
import { answerRetroxQuestion, deleteProfile, deleteRetro, finalRetro, withAura, initRetrox, interruptRetrox, mergeLatest, onRetroxChange, openRetro, pendingNotes, redoxChanges, redoxChart, redoxEnd, redoxProfile, redoxRun, redoxStep, refreshRedoxSkills, redoxProfiles, redoxUse, redoxWhich, restartRetrox, retroItemText, retroPicks, retroxState, sendToRetrox, suggestProfiles, writeRedox } from './retrox.ts';
import { pruneNotes } from './redoxNotes.ts';
import { pruneRuns } from './redoxRuns.ts';
import { deleteTemplate, flushLogs, followMentions, logPool, logWork, onWorklogChange, saveTemplate, setWorkingOn, templates, undoLog, workLog } from './worklog.ts';
import { logActivity, logReply, setEnergy, statsView } from './stats.ts';
import { installHooks, introSeen, setupView, testLogin } from './setup.ts';
import { clearData, removeHooks, resetSettings, restoreSettings } from './danger.ts';
import { cleanKinds, clearPhrase, PHRASE_HOOKS, PHRASE_RESET, phraseOk } from '../shared/danger.ts';
import { addTabFace } from './tabface.ts';
import { sendToSession } from './send.ts';
import { hasMessageBy, limitHit, schedule, scheduledTick, sendScheduledNow, unschedule } from './scheduled.ts';
import { checkUsage } from './usageCheck.ts';
import { cappedAct, initCapped } from './capped.ts';
import { setQuizStatus } from './quizDev.ts';
import { addProofs, readProofs, reportProblem } from './claw.ts';
import { FEATURES } from '../shared/features.ts';
import { allWins, awaySeen, claimGame, dropWin, endBreak, importKeeps, importWins, initCoach, keeps, notAWin, oldestCoin, placeKeep, startGame, takeBreak, ticketSeen } from './coach.ts';
import { addSpot, blindSpots, deleteSpot, editSpot, improveSpot, mergeSpots, tidySpots, undoTidy } from './blindspots.ts';
import { isOwnAgent } from './ownAgents.ts';
import { DATA_DIR, DIST_DIR, IDE_DIR, PORT, PROJECTS_DIR, REPO_DIR, SESSIONS_DIR } from './paths.ts';
import { healthSeen, setStartup, startupView } from './startup.ts';
import { pageOpened, sayHello, stopTray, trayStep } from './tray.ts';
import { meta, saveState, saveStateNow, state } from './state.ts';
import { onUsageChange } from './usage.ts';
import { ghostDraft, ghostMinPerWorkDay, ghostStart, ghostStop, ghostView } from './ghosts.ts';
import { dumpAdd, dumpApply, dumpEdit, dumpPropose, dumpRemove, dumpToTask, dumpUnpropose, dumpView } from './brainDump.ts';
import { aboutView, dismissUndo, saveAbout, settlePending, undoAbout } from './aboutMe.ts';
import { looseDismiss, looseIgnore, looseIgnored, looseUnignore, looseView, recheckLoose, wireLoose } from './loose.ts';
import { fileOf, getSnapshot, liveSession, onAsyncUpdate, rebuild } from './store.ts';
import { trickAction } from './trick.ts';
import { badgesExport, badgesImport, badgesSeen, badgesView, initBadges, onBadgesChange } from './badges/index.ts';
import { emit } from './events.ts';
import { checkNaps } from './naps.ts';
import { initNotifier, notifierView, notifyStep, onNote } from './notifier.ts';
import { answerPairing, devicesView, onDevicesChange, removeDevice, setClaude, waitingRequest } from './devices.ts';
import { resetLock } from './phoneLock.ts';
import { holdPermission, onPermitsChange, permissionOver, releasePermissions, sweepPermissions } from './permits.ts';
import { phoneLazerChanged } from './phoneLazer.ts';
import { handlePhone, isPhoneRequest, phoneBroadcast, setPhoneHooks } from './phone.ts';
import { initPush, pushLog } from './push.ts';
import { SERVE_COMMAND, tailscaleView, turnOnServe } from './tailscale.ts';
import { PAGE_EVENTS, type PageEvent } from '../shared/events.ts';

// ---- live updates (SSE) ----------------------------------------------------
/** 🕶️ what the page and the crew see: the lens applied (wiki/tags.md). Lazer, Stats and the Pond read getSnapshot(). */
const view = () => lensView(getSnapshot());
const clients = new Set<http.ServerResponse>();
let lastSent = '';

function broadcast(): void {
  const snap = view();
  const { generatedAt: _, ...rest } = snap;
  const json = JSON.stringify(rest);
  if (json === lastSent) return;
  lastSent = json;
  const msg = `event: snapshot\ndata: ${JSON.stringify(snap)}\n\n`;
  for (const c of clients) c.write(msg);
}

let pending: NodeJS.Timeout | undefined;
let running = false;
let retroxReady = false;
function scheduleRebuild(delay = 400): void {
  clearTimeout(pending);
  pending = setTimeout(async () => {
    if (running) return scheduleRebuild(delay);
    running = true;
    try {
      await rebuild();
      sweepPermissions(liveSession); // 📱 answered on the PC → its card on the phone goes
      onSnapshot(view()); // Moma decides if that's worth a rescore (debounced); hidden items never wake her (D-239)
      broadcast();
      vscodeBroadcast(view()); // 🧩 the side bar in VS Code (Phase 34)
      phoneBroadcast(); // 📱 the phone page's short view, if a phone has it open (29d)
      trayStep(view(), () => void quit()); // 👋 the icon next to the clock (Phase 31)
      notifyStep(view()); // 📱 what deserves a buzz, if you're away (D-1082); the lens view: hidden items never buzz (D-1087)
      if (!retroxReady) (retroxReady = true, initRetrox()); // 🪬 the retro on screen, once his dropdown has a snapshot to read
      armBlockerTimer();
    } catch (e) {
      console.error('rebuild failed:', e);
    } finally {
      running = false;
    }
  }, delay);
}

/** 🚧 a time blocker clears on the minute it says, not up to 10 s later (the poll) */
let blockerTimer: NodeJS.Timeout | undefined;
function armBlockerTimer(): void {
  clearTimeout(blockerTimer);
  const at = nextBlockerAt();
  if (at !== undefined) blockerTimer = setTimeout(() => scheduleRebuild(0), Math.min(Math.max(0, at - Date.now()) + 50, 2 ** 31 - 1));
}

function watch(dir: string, recursive: boolean): void {
  try {
    fs.watch(dir, { recursive }, () => scheduleRebuild());
  } catch {
    console.warn(`can't watch ${dir} — relying on polling`);
  }
}
onAsyncUpdate(() => scheduleRebuild(50));
onUsageChange(() => scheduleRebuild(50)); // ⛽ a run reported new limits (D-648)
wireLoose(() => scheduleRebuild(50), () => ({ sessions: getSnapshot().sessions, fileOf })); // 🫧 (D-622)
setInterval(() => void recheckLoose(), 60_000); // 🫧 committed + pushed meanwhile → its card goes by itself
// 👽 Lazer streams often (token by token) → its own SSE event, throttled, never rebuilds the snapshot
let lazerTimer: NodeJS.Timeout | undefined;
const lazerChanged = () => {
  phoneLazerChanged(); // 📱 his tab on the phone (30d)
  if (lazerTimer) return;
  lazerTimer = setTimeout(() => {
    lazerTimer = undefined;
    const msg = `event: lazer\ndata: ${JSON.stringify(lazerState())}\n\n`;
    for (const c of clients) c.write(msg);
  }, 80);
};
onLazerChange(lazerChanged);
// 🪵 a work log written / undone, "Working on" changed: his page updates; a written log also shows on its card
onWorklogChange(() => (lazerChanged(), scheduleRebuild(0)));
initLazer();
// 🪬 Retrox streams the same way, on his own channel
let retroxTimer: NodeJS.Timeout | undefined;
onRetroxChange(() => {
  if (retroxTimer) return;
  retroxTimer = setTimeout(() => {
    retroxTimer = undefined;
    const msg = `event: retrox\ndata: ${JSON.stringify(retroxState())}\n\n`;
    for (const c of clients) c.write(msg);
  }, 80);
});
// 📱 the notifier (Phase 29a): where its notes go: your phones (29c, Web Push), and with 🚩 notifyTest this PC too
initNotifier();
initPush();
onPermitsChange(() => scheduleRebuild(50)); // 📱 a permission to show, or gone
setPhoneHooks({ snap: view, changed: () => scheduleRebuild(0), answered: dropDrafts, sayToLazer: (text) => sayToLazer(text, undefined, true) }); // 📱 the phone page reads the lens view (D-1087)
initCapped({ snap: getSnapshot, changed: () => scheduleRebuild(0), replaced: hasMessageBy }); // ⛽ Auto continue's timer (Phase 29e); a missed reset is caught up
onNote((n) => {
  if (!FEATURES.notifyTest) return;
  const msg = `event: notify\ndata: ${JSON.stringify(n)}\n\n`;
  for (const c of clients) c.write(msg);
});
// 📱 Tailscale: who's the phone (its Host), asked every 30 s · a device waiting for your OK pops up on the PC page
void tailscaleView(true);
setInterval(() => void tailscaleView(), 30_000);
const devicesMsg = () => `event: devices\ndata: ${JSON.stringify({ waiting: waitingRequest() ?? null, devices: devicesView() })}\n\n`;
onDevicesChange(() => {
  const msg = devicesMsg();
  for (const c of clients) c.write(msg);
});
setInterval(() => waitingRequest(), 15_000); // a request past its 2 min expires by itself, and the PC prompt goes
// 🏅 badges: the one place they're plugged in (D-822). They listen to the 📣 bus; nothing else imports them
initBadges();
let badgesTimer: NodeJS.Timeout | undefined;
onBadgesChange(() => {
  if (badgesTimer) return;
  badgesTimer = setTimeout(() => {
    badgesTimer = undefined;
    const msg = `event: badges\ndata: ${JSON.stringify(badgesView())}\n\n`;
    for (const c of clients) c.write(msg);
  }, 120);
});
// 📣 once a minute: the clock moved on (end-of-day rules) + whether a task is in ⏳ doing (that's work)
setInterval(() => (checkNaps(), emit({ type: 'tick', at: Date.now(), doing: Object.values(state.tasks).some((t) => t.state === 'doing') })), 60_000); // 🎐 naps judged first (D-859)
pruneAudit(); // 🕰️ day files past the ⚙ cap go (D-553)
pruneNotes(); // 📝 ♾️ Redox notes nobody folded in, past the ⚙ cap (D-687)
pruneRuns(); // ▶️ runs past the 🕰️ Audit cap (D-918)
refreshRedoxSkills(); // ♾️ the router + profile front pages carry this version's instructions
setInterval(() => (pruneNotes(), pruneRuns()), 6 * 3600_000);
noteBedtime(); // 💤 D-479
initMoma({ snapshot: view, full: getSnapshot, fileOf, onUpdate: () => scheduleRebuild(50) });
initCoach(() => scheduleRebuild(0));
watch(SESSIONS_DIR, false);
watch(IDE_DIR, false);
watch(PROJECTS_DIR, true);
setInterval(() => scheduleRebuild(0), 10_000); // fs.watch can miss events on Windows

// ---- http ------------------------------------------------------------------
const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`, '127.0.0.1:4778', 'localhost:4778']);
const ALLOWED_ORIGINS = new Set([`http://127.0.0.1:${PORT}`, `http://localhost:${PORT}`, 'http://127.0.0.1:4778', 'http://localhost:4778']);

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

/** 👽 your message to Lazer, from the page or the phone */
function sayToLazer(words: string, files?: unknown, fromPhone = false): { ok: boolean; message?: string } {
  const text = words.slice(0, 20_000);
  const r = sendToLazer(expandMentions(getSnapshot(), text), files, fromPhone);
  if (r.ok) followMentions(getSnapshot(), text); // 🪵 the last @item you name = "Working on" (D-752); a refused message changes nothing
  return r;
}

/** 💬 once you've messaged a session, Lazer's and Moma's drafts for it are stale — don't show them again */
function dropDrafts(id: string): void {
  const m = meta(id);
  if (!m.draft && !m.recap?.draft) return;
  delete m.draft;
  if (m.recap) delete m.recap.draft;
  saveState();
  scheduleRebuild(0);
}

function sendJson(res: http.ServerResponse, code: number, body: unknown): void {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function readBody(req: http.IncomingMessage, max = 10_000): Promise<any> {
  return new Promise((resolve) => {
    let raw = '';
    req.setEncoding('utf8'); // a letter cut in two between chunks stays whole
    req.on('data', (c) => (raw += c).length > max && req.destroy());
    req.on('end', () => {
      try {
        resolve(JSON.parse(raw || '{}'));
      } catch {
        resolve({});
      }
    });
  });
}

function serveStatic(urlPath: string, res: http.ServerResponse): void {
  const safe = path.normalize(decodeURIComponent(urlPath)).replace(/^([/\\])+/, '');
  let file = path.join(DIST_DIR, safe);
  if (!file.startsWith(DIST_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    file = path.join(DIST_DIR, 'index.html'); // SPA fallback
  }
  if (!fs.existsSync(file)) {
    res.writeHead(503, { 'content-type': 'text/plain' });
    res.end('UI not built yet — run ./start-vs-stagent.sh (or npm run build)');
    return;
  }
  // index.html always fresh (else a refresh can keep running an old build); hashed assets can be cached forever
  const cache = path.basename(file) === 'index.html' ? 'no-cache' : 'public, max-age=31536000, immutable';
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': cache });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer((req, res) => {
  // one bad request (even a broken address like "/%") must never take the server down
  handleRequest(req, res).catch((e) => {
    console.error(`${req.method} ${req.url}:`, e);
    if (res.headersSent) res.destroy();
    else sendJson(res, 500, { error: 'Something went wrong. The details are in server.log.' });
  });
});

async function handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', `http://${req.headers.host}`);

  // 📱 the phone's door (D-1080): its own allowlist, never the routes below
  if (isPhoneRequest(req)) return void handlePhone(req, res, url).catch((e) => (console.error('📱', e), res.headersSent || sendJson(res, 500, { error: 'phone' })));

  // Only our own address: a web page that points its own domain at 127.0.0.1 (DNS rebinding) can't read your sessions.
  if (!ALLOWED_HOSTS.has(req.headers.host ?? '')) return sendJson(res, 403, { error: 'host' });
  // Local-only tool, but a random web page could still POST to localhost: only accept our own origin.
  const origin = req.headers.origin;
  if (req.method !== 'GET' && origin && !ALLOWED_ORIGINS.has(origin)) return sendJson(res, 403, { error: 'origin' });
  if (origin && req.method === 'POST') pageOpened(); // 👋 a click in a page that was open since yesterday

  if (url.pathname === '/api/sessions') return sendJson(res, 200, view());

  // 👽 what Lazer's stagent.mjs reads (D-112: CLI over the local API, no MCP)
  if (req.method === 'GET' && url.pathname === '/api/stats') return sendJson(res, 200, statsView(url.searchParams.get('days'), getSnapshot())); // 📊
  if (req.method === 'GET' && url.pathname === '/api/setup') return sendJson(res, 200, setupView()); // 👋 first-start checklist
  if (req.method === 'GET' && url.pathname === '/api/startup') return sendJson(res, 200, await startupView()); // 🖥️ start with Windows + 💾 backups
  if (req.method === 'GET' && url.pathname === '/api/extension') return sendJson(res, 200, extensionView()); // 🧩 ⚙ VS Code
  if (req.method === 'GET' && url.pathname === '/api/badges') return sendJson(res, 200, badgesView());
  if (req.method === 'GET' && url.pathname === '/api/claw/proofs') return sendJson(res, 200, readProofs()); // ✴️ what a real course may join (D-984)
  if (req.method === 'GET' && url.pathname === '/api/game') { const c = oldestCoin(); return sendJson(res, 200, { coins: FEATURES.freeCoins ? 1 : allWins().filter((w) => w.coin).length, free: FEATURES.freeCoins, aura: !FEATURES.freeCoins && !!c && !!withAura([c])[0].aura }); } // 🎮 aura: the next game's animal comes with ✨ (D-944)
  if (req.method === 'GET' && url.pathname === '/api/pond') return sendJson(res, 200, { wins: withAura(url.searchParams.get('all') ? allWins() : maskWins(allWins())), daysOff: state.daysOff, keeps: keeps(), ...(url.searchParams.get('all') ? { badges: badgesExport() } : {}) }); // 🗿 their spots (D-792) · 🐠 every win, forever (D-160); hidden names masked (D-246), except for 🐠 Export (?all=1) · ⛱️ days off ride along (D-550)
  if (req.method === 'GET' && url.pathname === '/api/audit') return sendJson(res, 200, { lines: itemHistory(url.searchParams.get('id') ?? '') }); // 🕰️ one item's history, its sessions' too
  if (req.method === 'GET' && url.pathname === '/api/moma/inputs') return sendJson(res, 200, { inputs: readInputs() }); // 🛸 the last crew / Moma inputs (D-351)
  if (req.method === 'GET' && url.pathname === '/api/loose/ignored') return sendJson(res, 200, { ignored: looseIgnored() }); // 🫧 ⚙ un-ignore
  if (req.method === 'GET' && url.pathname === '/api/devices') return sendJson(res, 200, { tailscale: await tailscaleView(url.searchParams.has('fresh')), devices: devicesView(), waiting: waitingRequest() ?? null, serveCommand: SERVE_COMMAND }); // 📱 ⚙ Devices
  if (req.method === 'GET' && url.pathname === '/api/notify') return sendJson(res, 200, { ...notifierView(), pushes: pushLog() }); // 📱 🔧 are you away, what's pending, what went out
  if (req.method === 'GET' && url.pathname === '/api/ghost') return sendJson(res, 200, { ...ghostView(), perWorkDay: ghostMinPerWorkDay() }); // 👻 for 👽 `ghost`
  if (req.method === 'GET' && url.pathname === '/api/dump') return sendJson(res, 200, { notes: dumpView() }); // 📬 for 👽 `dump`
  if (req.method === 'GET' && url.pathname === '/api/about') return sendJson(res, 200, aboutView() ?? { text: '' }); // 🪪 for 👽 `about`
  if (req.method === 'GET' && url.pathname === '/api/reminders') return sendJson(res, 200, { reminders: state.reminders, bedtime: { on: state.settings.bedtimeOn, at: state.settings.bedtime } }); // 🎗️ for 👽 `reminders`
  if (req.method === 'GET' && url.pathname === '/api/lazer') return sendJson(res, 200, lazerState());
  if (req.method === 'GET' && url.pathname === '/api/chat/file') {
    // 📎 a file you attached in 👽 Lazer's or 🪬 Retrox's chat: only from their uploads folder (D-1111)
    const who: ChatWho = url.searchParams.get('who') === 'retrox' ? 'retrox' : 'lazer';
    const file = uploadPath(who, url.searchParams.get('f') ?? '');
    if (!file) return sendJson(res, 404, { error: 'not found' });
    const IMG: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
    res.writeHead(200, { 'content-type': IMG[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'", 'content-disposition': /\.(png|jpe?g|gif|webp)$/i.test(file) ? 'inline' : 'attachment' });
    return void fs.createReadStream(file).pipe(res);
  }
  if (req.method === 'GET' && url.pathname === '/api/lazer/queue') return sendJson(res, 200, lazerQueue(getSnapshot()));
  if (req.method === 'GET' && url.pathname === '/api/lazer/item') return sendJson(res, 200, lazerItem(getSnapshot(), url.searchParams.get('ref') ?? ''));
  if (req.method === 'GET' && url.pathname === '/api/lazer/skills') return sendJson(res, 200, listSkills());
  if (req.method === 'GET' && url.pathname === '/api/lazer/worklog') return sendJson(res, 200, { entries: workLog(url.searchParams.get('id') ?? '') }); // 🪵 a card's section (D-764)
  if (req.method === 'GET' && url.pathname === '/api/lazer/templates') return sendJson(res, 200, { templates: templates() }); // 📋 D-712
  if (req.method === 'GET' && url.pathname === '/api/lazer/pool') return sendJson(res, 200, { items: logPool(getSnapshot()) }); // 🪵 "Working on" + best fit (D-707)
  if (req.method === 'GET' && url.pathname === '/api/lazer/tags') return sendJson(res, 200, lazerTags(getSnapshot())); // 🏷️ 🕶️
  if (req.method === 'GET' && url.pathname === '/api/lazer/search') return sendJson(res, 200, lazerSearch(getSnapshot(), url.searchParams.get('q') ?? ''));
  // 🪬 Retrox: the dropdown, his `stagent retro item`, ♾️ the diff before Write · ♾️ Redox's "which task am I on?" (D-557)
  if (req.method === 'GET' && url.pathname === '/api/retrox') return sendJson(res, 200, retroxState());
  if (req.method === 'GET' && url.pathname === '/api/retrox/picks') return sendJson(res, 200, { picks: retroPicks() });
  if (req.method === 'GET' && url.pathname === '/api/retrox/item') {
    const r = await retroItemText(url.searchParams.get('id') ?? '');
    return typeof r === 'string' ? sendJson(res, 200, { text: r }) : sendJson(res, 404, r);
  }
  if (req.method === 'GET' && url.pathname === '/api/retrox/skills') return sendJson(res, 200, retroxSkills()); // 🪬 his "/" menu
  if (req.method === 'GET' && url.pathname === '/api/retrox/changes') return sendJson(res, 200, redoxChanges() ?? { none: true });
  if (req.method === 'GET' && url.pathname === '/api/redox/which') return sendJson(res, 200, redoxWhich(url.searchParams.get('cwd') ?? ''));
  if (req.method === 'GET' && url.pathname === '/api/redox/profiles') return sendJson(res, 200, { profiles: redoxProfiles(), notes: pendingNotes() });
  if (req.method === 'GET' && url.pathname === '/api/redox/profile') return sendJson(res, 200, redoxProfile(url.searchParams.get('name') ?? '')); // 📖 D-697
  if (req.method === 'GET' && url.pathname === '/api/redox/run') return sendJson(res, 200, redoxRun(url.searchParams.get('id') ?? '')); // ▶️ D-917
  if (req.method === 'GET' && url.pathname === '/api/redox/suggest') return sendJson(res, 200, suggestProfiles(url.searchParams.get('id') ?? '')); // ♾️ D-590
  if (req.method === 'GET' && url.pathname === '/api/lazer/spots') return sendJson(res, 200, { spots: blindSpots(), hidden: state.settings.hideBlindSpots }); // 🧠 D-274 · 🙈 D-291

  // 🧩 the VS Code extension: one open line per window (Phase 34). Never for a web page
  if (url.pathname.startsWith('/api/vscode/') && isBrowser(req)) return sendJson(res, 403, { error: 'Only the VS Code extension can do that.' });
  if (req.method === 'GET' && url.pathname === '/api/vscode/events') return connectWindow(req, res, url, view());

  if (url.pathname === '/api/events') {
    pageOpened(); // 👋
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    res.write(`event: snapshot\ndata: ${JSON.stringify(view())}\n\n`);
    res.write(`event: lazer\ndata: ${JSON.stringify(lazerState())}\n\n`);
    res.write(`event: retrox\ndata: ${JSON.stringify(retroxState())}\n\n`);
    res.write(`event: badges\ndata: ${JSON.stringify(badgesView())}\n\n`);
    res.write(devicesMsg()); // 📱 a device may be waiting for your OK right now
    clients.add(res);
    emit({ type: 'app:open' });
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.on('close', () => {
      clearInterval(ping);
      clients.delete(res);
    });
    return;
  }

  // Claude Code http hooks (no Origin header). Answer instantly with {} — never steer Claude. Only a permission may wait
  // for your tap on the phone (D-1125)
  if (url.pathname === '/hook' && req.method === 'POST') {
    const body = await readBody(req, 32_000_000); // a whole file can be in there
    const own = isOwnAgent(body?.session_id, body?.cwd);
    if (own || body?.hook_event_name !== 'PermissionRequest' || !holdPermission(body, res, Number(req.headers['x-vs-stagent-asked-at']) || undefined)) sendJson(res, 200, {});
    if (own) return; // 👽 🪬 our own agents' events: no queue item, no recaps, no activity (D-556)
    const o = handleHook(body, typeof body?.session_id === 'string' ? fileOf(body.session_id) : undefined);
    if (o.id && body.hook_event_name === 'PostToolUse') permissionOver(o.id, body);
    if (o.id && o.event === 'ended') permissionOver(o.id);
    if (o.id && o.event === 'capped') limitHit(o.id); // ⏰ it stopped the message we just sent: once more after the reset
    if (o.waitedMs) logReply(o.waitedMs); // 📊 how fast you answer
    if (o.event === 'prompted' && o.id) logActivity(o.id, 'prompt');
    if (o.event === 'prompted' && o.id) {
      emit({ type: 'session:prompt', id: o.id, at: Date.now() });
      touch(); // you're active
      userChose(o.id); // the minds that predicted this pick gain trust (D-84)
      if (sessionStartedWork(o.id)) scheduleRebuild(50); // its task → ⏳ doing by itself (D-138)
    }
    if ((o.event === 'stopped' || o.event === 'needs-you') && o.id) queueRecap(o.id);
    if (o.changed) scheduleRebuild(50);
    return;
  }

  if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
    if (!req.headers['content-type']?.includes('application/json')) return sendJson(res, 415, { error: 'json only' });
    const big = url.pathname === '/api/coach/import' || url.pathname === '/api/lazer/send' || url.pathname === '/api/retrox/send'; // 🐠 a pond file · 📎 attachments
    const body = await readBody(req, big ? 120_000_000 : url.pathname === '/api/schedule' ? 100_000 : 10_000);
    const id = String(body.id ?? '');
    const known = getSnapshot().sessions.some((s) => s.id === id);
    pageSeen(); // you clicked something on the page (also = active)
    if (url.pathname === '/api/badges/seen') return (badgesSeen(), sendJson(res, 200, { ok: true })); // 🏅 page opened → the dot goes (D-798)
    // 📣 facts only the page sees (a Pond click, a quiz answer…): only the known kinds get through
    if (url.pathname === '/api/event') return (typeof body.type === 'string' && PAGE_EVENTS.has(body.type) && emit(body as PageEvent), sendJson(res, 200, { ok: true }));
    // 📱 devices: the PC page only, never 👽 Lazer's curl (no browser Origin): letting a device in is your click (D-1070)
    if (url.pathname.startsWith('/api/devices/')) {
      if (!origin || !ALLOWED_ORIGINS.has(origin)) return sendJson(res, 403, { error: 'Only the ⚙ page can do that.' });
      const op = url.pathname.slice('/api/devices/'.length);
      if (op === 'approve' || op === 'deny') return sendJson(res, 200, { ok: answerPairing(op === 'approve') });
      if (op === 'remove') return sendJson(res, 200, { ok: removeDevice(String(body.id ?? '')) });
      if (op === 'claude') return sendJson(res, 200, { ok: setClaude(String(body.id ?? ''), body.on === true) });
      if (op === 'reset-lock') return sendJson(res, 200, { ok: resetLock(String(body.id ?? '')) });
      if (op === 'serve') return sendJson(res, 200, await turnOnServe());
      return sendJson(res, 404, { error: 'not found' });
    }
    // 🎮 games: the page only (a coin is yours to play, not 👽 Lazer's: his curl has no browser Origin)
    if (url.pathname === '/api/game/start' || url.pathname === '/api/game/claim') {
      if (!origin || !ALLOWED_ORIGINS.has(origin)) return sendJson(res, 403, { error: 'Only the 🎮 page can play.' });
      const out = url.pathname === '/api/game/start' ? startGame(body.game) : claimGame(body.id, body.pick, body.flags);
      if (!out) return sendJson(res, 409, { error: 'No coin to spend, or that game is over.' });
      scheduleRebuild(0);
      return sendJson(res, 200, out);
    }
    // ✴️ Claw Dash test mode (D-993, D-999): the page only, and refused unless shared/features.ts says clawTest
    if (url.pathname === '/api/claw/proof' || url.pathname === '/api/claw/report') {
      if (!origin || !ALLOWED_ORIGINS.has(origin)) return sendJson(res, 403, { error: 'Only the 🎮 page can do that.' });
      return sendJson(res, 200, url.pathname === '/api/claw/proof' ? addProofs(body) : reportProblem(body));
    }
    if (url.pathname === '/api/here') return sendJson(res, 200, { ok: true }); // 💤 heartbeat while the page is visible + used (NOT /api/seen = session seen)
    if (url.pathname === '/api/dev/quiz') return sendJson(res, 200, setQuizStatus(id, String(body.status ?? ''), typeof body.comment === 'string' ? body.comment : undefined)); // 🧩 dev only: edits web/quizzes/*.ts (refused unless shared/features.ts says so)

    // ---- 🧨 Danger zone + ⟲ (D-660…D-680) ----
    if (url.pathname.startsWith('/api/danger/')) {
      // the ⚙ page only, never 👽 Lazer (D-676): his curl has no browser Origin / Sec-Fetch-Site. A fetch from our page always has both.
      if (!origin || !ALLOWED_ORIGINS.has(origin) || req.headers['sec-fetch-site'] !== 'same-origin') return sendJson(res, 403, { error: 'Only the ⚙ Settings page can do this.' });
      const op = url.pathname.slice('/api/danger/'.length);
      const wrong = (phrase: string) => sendJson(res, 400, { error: `Type "${phrase}" to confirm.` });
      if (op === 'reset') {
        // a section's ⟲ = the usual yes/no, no typing (D-679); everything = the typed phrase (D-665)
        const section = typeof body.section === 'string' ? body.section : undefined;
        if (!section && !phraseOk(body.phrase, PHRASE_RESET)) return wrong(PHRASE_RESET);
        const before = resetSettings(section);
        if (!before) return sendJson(res, 400, { error: 'no such section' });
        scheduleRebuild(0);
        return sendJson(res, 200, { ok: true, before, settings: state.settings });
      }
      if (op === 'restore') {
        if (!restoreSettings(body.before)) return sendJson(res, 400, { error: 'nothing to restore' });
        scheduleRebuild(0);
        return sendJson(res, 200, { ok: true, settings: state.settings });
      }
      if (op === 'clear') {
        const kinds = cleanKinds(body.kinds);
        if (!phraseOk(body.phrase, clearPhrase(kinds))) return wrong(clearPhrase(kinds));
        const r = await clearData(kinds);
        scheduleRebuild(0);
        return sendJson(res, r.ok ? 200 : 400, r);
      }
      if (op === 'hooks') {
        if (!phraseOk(body.phrase, PHRASE_HOOKS)) return wrong(PHRASE_HOOKS);
        const r = await removeHooks();
        scheduleRebuild(0);
        return sendJson(res, r.ok ? 200 : 500, { ...r, setup: setupView() });
      }
      return sendJson(res, 404, { error: 'op: reset, restore, clear or hooks' });
    }

    // ---- 👽 Lazer ----
    if (url.pathname.startsWith('/api/lazer/')) {
      const op = url.pathname.slice('/api/lazer/'.length);
      if (op === 'send') {
        return sendJson(res, 200, sayToLazer(String(body.text ?? ''), body.files));
      }
      // 🪵 work log (D-701…D-711, D-752…D-755) · 📋 templates (D-712…D-715)
      if (op === 'working') return sendJson(res, 200, setWorkingOn(getSnapshot(), typeof body.ref === 'string' && body.ref ? body.ref : null));
      if (op === 'log') {
        const r = logWork(getSnapshot(), String(body.ref ?? ''), String(body.request ?? ''), String(body.summary ?? ''), body.auto === true);
        return sendJson(res, r.ok ? 200 : 400, r);
      }
      if (op === 'log-undo') return sendJson(res, 200, { ok: undoLog(String(body.lid ?? '')) });
      if (op === 'template') {
        const r = body.delete ? { ok: deleteTemplate(String(body.id ?? '')) } : saveTemplate(body);
        return sendJson(res, r.ok ? 200 : 400, r);
      }
      if (op === 'permission') return sendJson(res, 200, { ok: answerPermission(String(body.requestId ?? ''), String(body.decision ?? 'deny')) });
      if (op === 'answer') return sendJson(res, 200, answerLazerQuestion(String(body.requestId ?? ''), body.answers ?? null)); // ❓ D-1111
      if (op === 'interrupt') return interruptLazer(), sendJson(res, 200, { ok: true });
      if (op === 'options') return setLazerOptions({ model: body.model, mode: body.mode }), sendJson(res, 200, { ok: true });
      if (op === 'new') return await newChat(body.memory === true), sendJson(res, 200, { ok: true });
      return sendJson(res, 404, { error: 'not found' });
    }
    // ---- 🪬 Retrox ----
    if (url.pathname.startsWith('/api/retrox/')) {
      const op = url.pathname.slice('/api/retrox/'.length);
      if (op === 'open') return sendJson(res, 200, openRetro(typeof body.id === 'string' && body.id ? body.id : null));
      if (op === 'send') {
        // "/" and "@" like Lazer's box; the skill lookup reads your words only, not the @ context (JSON paths)
        const text = String(body.text ?? '').slice(0, 20_000);
        const full = expandMentions(getSnapshot(), text) + expandSkillMentions(text).slice(text.length);
        return sendJson(res, 200, sendToRetrox(text, full, body.files));
      }
      if (op === 'interrupt') return interruptRetrox(), sendJson(res, 200, { ok: true });
      if (op === 'answer') return sendJson(res, 200, answerRetroxQuestion(String(body.requestId ?? ''), body.answers ?? null)); // ❓ D-1111
      if (op === 'final') return sendJson(res, 200, finalRetro(typeof body.profile === 'string' && body.profile ? body.profile : undefined));
      if (op === 'merge') return sendJson(res, 200, mergeLatest()); // 🔀 D-756
      if (op === 'delete') return sendJson(res, 200, await deleteRetro()); // 🗑️ D-767
      if (op === 'write') {
        const r = writeRedox(String(body.key ?? ''), typeof body.name === 'string' ? body.name : undefined);
        return sendJson(res, r.ok ? 200 : 400, r);
      }
      return sendJson(res, 404, { error: 'not found' });
    }
    if (url.pathname === '/api/redox/use') {
      // 🔢 from `stagent redox use / go` in your work sessions (D-688, D-757)
      const r = redoxUse(String(body.name ?? ''), body.go === true, String(body.cwd ?? ''), typeof body.flow === 'string' ? body.flow.slice(0, 50_000) : undefined, typeof body.run === 'string' ? body.run : undefined);
      if (r.ok) scheduleRebuild(0); // ▶️ the card label + the live page move now, not at the next 10 s rebuild
      return sendJson(res, r.ok ? 200 : 400, r);
    }
    if (url.pathname === '/api/redox/chart') {
      // ▶️ Redox's chart for the task at hand → a stored run + its short link (D-917)
      const r = redoxChart(String(body.name ?? ''), String(body.flow ?? '').slice(0, 50_000), String(body.cwd ?? ''), typeof body.run === 'string' ? body.run : undefined);
      return sendJson(res, r.ok ? 200 : 400, r);
    }
    if (url.pathname === '/api/redox/step') {
      const r = redoxStep(String(body.run ?? ''), String(body.step ?? ''), String(body.state ?? 'now'), body.also === true, String(body.cwd ?? ''));
      if (r.ok) scheduleRebuild(0);
      return sendJson(res, r.ok ? 200 : 400, r);
    }
    if (url.pathname === '/api/redox/end') {
      const r = redoxEnd(String(body.run ?? ''), String(body.how ?? 'done'), typeof body.why === 'string' ? body.why : undefined);
      if (r.ok) scheduleRebuild(0);
      return sendJson(res, r.ok ? 200 : 400, r);
    }
    if (url.pathname === '/api/redox/delete') {
      const r = deleteProfile(String(body.name ?? ''));
      return sendJson(res, r.ok ? 200 : 400, r);
    }
    if (url.pathname === '/api/draft') {
      if (!known) return sendJson(res, 404, { error: 'unknown session' });
      meta(id).draft = String(body.text ?? '').slice(0, 2000) || undefined;
      meta(id).draftAt = Date.now();
      saveState();
      scheduleRebuild(0);
      return sendJson(res, 200, { ok: true });
    }

    // 🔗 a local file or folder a chat names: VSCode for a file, Explorer for a folder (D-1111)
    if (url.pathname === '/api/chat/open') return sendJson(res, 200, await openLocal(String(body.href ?? '').slice(0, 2000), homeOf(body.who === 'retrox' ? 'retrox' : 'lazer')));
    if (url.pathname === '/api/vscode/window') return sendJson(res, 200, { ok: windowSays(body) });
    if (url.pathname === '/api/jump' || url.pathname === '/api/vscode/switch') {
      const fromKey = url.pathname === '/api/vscode/switch' ? String(body.windowKey ?? '') : undefined;
      const result = await goToSession(getSnapshot(), id, { force: body.force === true, prompt: typeof body.prompt === 'string' ? body.prompt : undefined, fromKey });
      if (result.ok) (userChose(id), logActivity(id, 'jump'));
      if (result.ok && typeof body.prompt === 'string' && body.prompt.trim()) dropDrafts(id); // you wrote your own → the old draft is stale
      scheduleRebuild(50);
      return sendJson(res, result.ok ? 200 : result.status === 'error' ? 400 : 409, result);
    }

    // ---- 🛸 Moma ----
    if (url.pathname === '/api/moma/run') {
      void runScoring('manual');
      return sendJson(res, 200, { ok: true });
    }
    if (url.pathname === '/api/moma/say') {
      const r = await say(String(body.text ?? '').slice(0, 300), id || undefined); // 🎤 = the manual trigger (D-120)
      return sendJson(res, r.ok ? 200 : 400, r);
    }
    // 💲 Moma's soft budget per day (D-315, D-316): steps of $0.05, 0 = never nudge
    if (url.pathname === '/api/moma/budget') {
      const usd = Math.round(Number(body.usd) * 100) / 100;
      if (!Number.isFinite(usd) || usd < 0 || usd > 100) return sendJson(res, 400, { error: 'a dollar amount, 0 = never nudge' });
      state.moma.dailyBudgetUsd = usd;
      saveState();
      scheduleRebuild(0);
      return sendJson(res, 200, { ok: true, usd });
    }
    if (url.pathname === '/api/moma/auto') {
      if (state.moma.auto && body.on !== true) {
        const m = momaStatus();
        emit({ type: 'moma:auto-off', overBudget: m.budgetUsd > 0 && m.costToday > m.budgetUsd }); // the same test as the page's warning card
      }
      setAuto(body.on === true);
      scheduleRebuild(0);
      return sendJson(res, 200, { ok: true });
    }
    // ---- 📝 tasks ----
    if (url.pathname.startsWith('/api/task/')) {
      const op = url.pathname.slice('/api/task/'.length);
      let ok: unknown = false;
      const ids = Array.isArray(body.ids) ? body.ids.map(String).slice(0, 500) : [];
      const resolve = (ref: string) => blockerRef(getSnapshot(), ref); // 🚧 after @task / @fox
      if (op === 'create') ok = createTask(String(body.title ?? ''), resolve);
      else if (op === 'delete') ok = deleteTasks(ids) > 0;
      else if (op === 'restore') ok = restoreTasks(ids) > 0;
      else if (op === 'ledger') ok = editFocus(state.ledger[id], body.focusMin); // fix the real minutes (Moma learns from it)
      else if (op === 'lazer-done') ok = lazerDone(id, String(body.result ?? '')); // 👽 → card shows "Done by Lazer · review"
      else if (op === 'lazer-review') {
        // ✓ Got it → really done (the 👽 tag stays, D-79) · ↩ Not yet → back to todo
        const t = state.tasks[id];
        if (t?.lazerDone) ok = body.ok === true ? taskAction(id, 'done') : (delete t.lazerDone, saveState(), true);
      }
      else if (op === 'update') {
        const bad = badDueText(body.patch);
        if (bad) return sendJson(res, 400, { error: bad });
        if (!updateTask(id, body.patch ?? {})) return sendJson(res, 400, { error: lastRefusal() ?? 'bad task request', message: lastRefusal() });
        scheduleRebuild(0);
        return sendJson(res, 200, { ok: true, due: state.tasks[id]?.due ?? null }); // the date really saved → Lazer echoes it
      }
      else if (op === 'sub') {
        ok = subtaskOp(id, String(body.op ?? ''), body, resolve);
        // 👽 his `stagent` CLI posts one step per call, with no browser Sec-Fetch-Site (the page always sends same-origin)
        if (ok && (body.op === 'add' || body.op === 'after') && req.headers['sec-fetch-site'] !== 'same-origin') emit({ type: 'task:steps-added', id, n: 1, by: 'lazer' });
      }
      else if (op === 'action') {
        ok = taskAction(id, String(body.action ?? ''), body.reason);
        if (ok && body.action === 'start') (userChose(id), logActivity(id, 'task'));
      } else if (op === 'open') {
        // 🔗 `link` = which one (index); none = the highlighted one (D-436). Opening is never logged (D-508)
        const t = state.tasks[id];
        const target = t?.links?.[Number.isInteger(body.link) ? body.link : (t?.linkSel ?? 0)];
        if (!t || !target) return sendJson(res, 400, { ok: false, message: 'No link — add one in the editor (✎)' });
        if (target.kind === 'lazer') {
          // 👽 the task's "Open" is a prompt for Lazer → send it, the page switches to the Lazer tab
          const r = sendToLazer(`${target.prompt}

(This is for my task "${t.title}" — ref ${t.id.slice(0, 8)}. When you're done, use lazer-done.)`);
          if (r.ok && t.state === 'todo') taskAction(id, 'start');
          scheduleRebuild(0);
          return sendJson(res, r.ok ? 200 : 400, { ...r, lazer: true });
        }
        const r = await openTarget(target);
        if (r.ok && t.state === 'todo') taskAction(id, 'start'); // opening it = doing it → clock starts
        if (r.ok) userChose(id);
        scheduleRebuild(0);
        return sendJson(res, r.ok ? 200 : 400, r);
      }
      const why = ['create', 'sub', 'action'].includes(op) ? lastRefusal() : undefined; // 🚧 loops, 🔁 rules say why
      if (!ok) return sendJson(res, 400, { error: why ?? 'bad task request', message: why });
      scheduleRebuild(0);
      return sendJson(res, 200, { ok: true, task: typeof ok === 'object' ? ok : undefined });
    }
    if (url.pathname === '/api/suggest') {
      const sid = String(body.id ?? '');
      const act = String(body.action ?? '');
      const r = sid.startsWith('link|') ? linkAction(sid, act) : sid === 'bedtime' || sid === 'juggle' || sid.startsWith('remind|') ? nudgeAction(sid, act) : suggestionAction(sid, act); // 🔗 D-142 · 💤 🎗️ 🤹🏻‍♂️
      scheduleRebuild(0);
      return sendJson(res, r ? 200 : 400, { ok: !!r });
    }
    // ---- 💟 coach (D-154, D-157) ----
    if (url.pathname.startsWith('/api/coach/')) {
      const op = url.pathname.slice('/api/coach/'.length);
      if (op === 'import') {
        const added = importWins(body.wins); // 🐠 merge an exported pond (D-159)
        const daysOff = importDaysOff(body.daysOff); // ⛱️ in the same file (D-550)
        if (added >= 0) importKeeps(body.keeps); // 🗿 after the wins: they decide how many keepsakes there are
        if (added >= 0) badgesImport(body.badges); // 🏅 never lost: they come back with the pond (D-806)
        scheduleRebuild(0);
        return sendJson(res, added >= 0 ? 200 : 400, { ok: added >= 0, added, daysOff });
      }
      const ok =
        op === 'keep' ? placeKeep(body.n, body) : op === 'take' ? takeBreak(body.min) : op === 'not-a-win' ? notAWin(String(body.id ?? '')) : op === 'end' ? endBreak() : op === 'away-seen' ? (awaySeen(), true) : op === 'ticket-seen' ? (ticketSeen(), true) : false;
      scheduleRebuild(0);
      return sendJson(res, ok ? 200 : 400, { ok });
    }
    // ---- 👋 setup + intro (D-170) ----
    if (url.pathname === '/api/setup/hooks') {
      const r = await installHooks();
      scheduleRebuild(0);
      return sendJson(res, r.ok ? 200 : 500, { ...r, setup: setupView() });
    }
    if (url.pathname === '/api/quit') return (sendJson(res, 200, { ok: true }), void quit());
    if (url.pathname === '/api/startup') {
      const done = await setStartup(body.on === true); // 🖥️ start with Windows
      scheduleRebuild(0); // 👋 the icon comes or goes with it
      return sendJson(res, 200, done);
    }
    if (url.pathname === '/api/extension') return sendJson(res, 200, await setExtension(body.edition, body.on === true)); // 🧩 ⚙ VS Code
    if (url.pathname === '/api/health/seen') {
      healthSeen();
      scheduleRebuild(0);
      return sendJson(res, 200, { ok: true });
    }
    if (url.pathname === '/api/setup/login') return sendJson(res, 200, await testLogin());
    if (url.pathname === '/api/intro/seen') return (introSeen(), sendJson(res, 200, { ok: true }));
    if (url.pathname === '/api/send') {
      // 📨 into the running session's own inbox; you stay on the page (D-188, D-189)
      const s = getSnapshot().sessions.find((x) => x.id === id);
      if (!s) return sendJson(res, 404, { ok: false, message: 'Unknown session' });
      const r = await sendToSession(id, String(body.text ?? ''));
      if (r.ok) (logActivity(id, 'prompt'), dropDrafts(id));
      return sendJson(res, r.ok ? 200 : 400, { ...r, message: r.ok ? `📨 Sent to ${s.animal.emoji} ${s.animal.name}. It shows in VSCode as a message from VS-Stagent.` : r.message });
    }
    if (url.pathname === '/api/usage/check') {
      const ok = await checkUsage(); // ⛽ no Claude run, no tokens (D-1185)
      return sendJson(res, ok ? 200 : 502, ok ? { ok } : { ok, message: 'Claude didn’t answer. Try again in a moment.' });
    }
    if (url.pathname === '/api/schedule') {
      // ⏰ a message for later: add · cancel · send now (D-1186)
      const s = getSnapshot().sessions.find((x) => x.id === id);
      if (!s) return sendJson(res, 404, { ok: false, message: 'Unknown session' });
      const open = s.state !== 'ended';
      const r = body.op === 'cancel' ? unschedule(id, body.messageId) : body.op === 'now' ? await sendScheduledNow(id, body.messageId, open) : open ? await schedule(id, body.text, body.at, 'pc') : { ok: false, message: 'Its tab is closed, so it can’t get messages.' };
      if (r.ok && body.op !== 'cancel' && body.op !== 'now') dropDrafts(id);
      scheduleRebuild(0);
      return sendJson(res, r.ok ? 200 : 400, r);
    }
    if (url.pathname === '/api/capped') {
      // ⛽ [Auto continue] (past the reset: now) · [✕] cancels it (Phase 29e)
      if (!known) return sendJson(res, 404, { ok: false, message: 'Unknown session' });
      const r = cappedAct(id, body.op === 'cancel' ? 'cancel' : 'auto');
      if (r.ok) scheduleRebuild(0);
      return sendJson(res, r.ok ? 200 : 400, r);
    }
    if (url.pathname === '/api/tabface') {
      // 🦊 only on your click (D-187): put the session's animal in front of its VSCode tab name
      const s = getSnapshot().sessions.find((x) => x.id === id);
      if (!s) return sendJson(res, 404, { ok: false, message: 'Unknown session' });
      const r = s.tabFace ? { ok: true, message: 'Already has its face.' } : addTabFace(s, fileOf(id), s.title);
      scheduleRebuild(0);
      return sendJson(res, r.ok ? 200 : 400, r);
    }
    if (url.pathname === '/api/settings') {
      // ⚙ (D-197): partial update; anything invalid keeps its old value
      const before = state.settings;
      state.settings = cleanSettings({ ...before, ...body }, before);
      applySettings(state.settings);
      noteBedtime(); // 💤 tonight uses the new one, past nights keep theirs (D-479)
      saveState();
      if (before.spice !== state.settings.spice || before.lazerMcp !== state.settings.lazerMcp) restartLazer(); // Lazer reads both at start
      if (before.retroxModel !== state.settings.retroxModel) restartRetrox(); // 🪬 his next message runs on the new model
      if (before.theme !== state.settings.theme) emit({ type: 'settings:theme', theme: state.settings.theme });
      if (before.spice !== state.settings.spice) emit({ type: 'settings:spice', level: state.settings.spice });
      scheduleRebuild(0);
      return sendJson(res, 200, { ok: true, settings: state.settings });
    }
    if (url.pathname === '/api/trick') {
      const ok = trickAction(body.action); // 🎃 skip · keep · drop (D-786)
      scheduleRebuild(0);
      return sendJson(res, ok ? 200 : 400, { ok });
    }
    if (url.pathname === '/api/energy') {
      const ok = setEnergy(body.level); // 🔋 tap: 1 · 2 · 3, or null = back to the guess
      if (ok && state.energyOverride) emit({ type: 'crew:used', how: 'energy', at: Date.now() });
      scheduleRebuild(0);
      return sendJson(res, ok ? 200 : 400, { ok });
    }
    // 💧 🧘 both at once (older pages / Lazer); ⚙ sets each one through /api/settings (D-652)
    if (url.pathname === '/api/wellness') {
      applySettings(Object.assign(state.settings, { waterOn: body.on === true, stretchOn: body.on === true }));
      saveState();
      scheduleRebuild(0);
      return sendJson(res, 200, { ok: true });
    }
    // ⛱️ days off: { op: add | remove, days: ['YYYY-MM-DD', …] } (D-296, D-390)
    if (url.pathname === '/api/daysoff') {
      if (body.op !== 'add' && body.op !== 'remove') return sendJson(res, 400, { error: 'op: add or remove' });
      // 👽 Lazer sends words ("fri", "mon..fri"); the Calendar sends YYYY-MM-DD
      const days = body.text !== undefined ? parseDays(body.text) : body.days;
      if (days && !Array.isArray(days) && typeof days === 'object' && 'error' in days) return sendJson(res, 400, days);
      const r = setDaysOff(days, body.op === 'add');
      if ('error' in r) return sendJson(res, 400, r);
      // ⚠️ things due on the new days off: the dates stay, you just get told (D-392)
      const added = body.op === 'add' ? new Set(r.changed) : new Set<string>();
      const due = Object.values(state.tasks).filter((t) => t.due && !t.archived && t.state !== 'done' && added.has(new Date(t.due).toLocaleDateString('en-CA'))).length;
      scheduleRebuild(0);
      return sendJson(res, 200, { ok: true, ...r, due, daysOff: state.daysOff });
    }
    // 🫧 { op: open | once | forever | unignore, id, files?, repo?, file? } (D-624…D-627, D-646)
    if (url.pathname === '/api/loose') {
      const op = String(body.op ?? '');
      if (op === 'open') {
        const c = looseView().find((x) => x.id === id);
        if (!c?.repo) return sendJson(res, 400, { error: 'no such card' });
        const r = await openTarget({ kind: 'vscode', path: c.repo });
        if (r.ok) emit({ type: 'loose:dealt', id });
        return sendJson(res, 200, r); // the card stays: it goes once the repo is clean
      }
      if (op === 'once') {
        looseDismiss(id);
        scheduleRebuild(0);
        return sendJson(res, 200, { ok: true });
      }
      if (op === 'forever') {
        const files = Array.isArray(body.files) ? body.files.filter((x: unknown): x is string => typeof x === 'string') : [];
        if (!(await looseIgnore(id, files))) return sendJson(res, 400, { error: 'pick at least one file' });
        scheduleRebuild(0);
        return sendJson(res, 200, { ok: true });
      }
      if (op === 'unignore' && typeof body.repo === 'string' && typeof body.file === 'string') {
        looseUnignore(body.repo, body.file);
        return sendJson(res, 200, { ok: true, ignored: looseIgnored() });
      }
      return sendJson(res, 400, { error: 'op: open, once, forever or unignore' });
    }
    // 👻 { op: start | stop | draft, text? } (D-640…D-643): the page and 👽 Lazer (no Allow click, D-632)
    if (url.pathname === '/api/ghost') {
      const op = String(body.op ?? '');
      const text = typeof body.text === 'string' ? body.text : undefined;
      if (op === 'start') {
        const ok = ghostStart(text);
        scheduleRebuild(0);
        return sendJson(res, ok ? 200 : 409, ok ? { ok: true } : { error: 'a ghost is already here: stop it first' });
      }
      if (op === 'stop') {
        const r = ghostStop(text);
        scheduleRebuild(0);
        return r ? sendJson(res, 200, { ok: true, ...r }) : sendJson(res, 409, { error: 'no ghost right now' });
      }
      if (op === 'draft') {
        ghostDraft(text ?? '');
        scheduleRebuild(300);
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 400, { error: 'op: start, stop or draft' });
    }
    // 📬 brain dump { op: add | edit | remove | task | propose | unpropose | apply } (D-770, D-781): the page + 👽 Lazer
    if (url.pathname === '/api/dump') {
      const op = String(body.op ?? '');
      const id = String(body.id ?? '');
      const done = (r: object, code = 200) => (scheduleRebuild(0), sendJson(res, code, r));
      if (op === 'add') {
        const n = dumpAdd(body.text);
        return typeof n === 'string' ? sendJson(res, 400, { error: n }) : done({ ok: true, note: n });
      }
      if (op === 'edit') return dumpEdit(id, body.text) ? done({ ok: true }) : sendJson(res, 400, { error: 'no such note, or it’s empty' });
      if (op === 'remove') {
        const n = dumpRemove(id);
        return n ? done({ ok: true, note: n }) : sendJson(res, 404, { error: 'no such note' });
      }
      if (op === 'restore' && body.note && typeof body.note.text === 'string') {
        const n = dumpAdd(body.note.text); // 🗑 Undo: back in, as a new note at the top
        return typeof n === 'string' ? sendJson(res, 400, { error: n }) : done({ ok: true, note: n });
      }
      if (op === 'task') {
        const r = dumpToTask(id);
        return r.ok ? done(r) : sendJson(res, 400, { error: r.message });
      }
      if (op === 'propose') {
        const r = dumpPropose(id, body.proposal);
        return r.ok ? done(r) : sendJson(res, 400, { error: r.message });
      }
      if (op === 'unpropose') return done({ ok: dumpUnpropose(id) });
      if (op === 'apply') return done(dumpApply(Array.isArray(body.ids) ? body.ids.map(String) : []));
      return sendJson(res, 400, { error: 'op: add, edit, remove, restore, task, propose, unpropose or apply' });
    }
    // 🪪 About me { op: set | undo | save-pending | discard-pending | dismiss } (D-807…D-816). by: 'lazer' = his CLI
    // (saved with an Undo; ⚠️ waits for your click); anything else = you on ⚙ (⚠️ → flags back until force)
    if (url.pathname === '/api/about') {
      const op = String(body.op ?? '');
      const done = (r: { ok: boolean; message?: string }) => (scheduleRebuild(0), sendJson(res, r.ok ? 200 : 400, r));
      if (op === 'set') {
        const r = saveAbout(body.text, body.by === 'lazer' ? 'lazer' : 'you', body.force === true && body.by !== 'lazer');
        return r.flags && !r.ok ? sendJson(res, 200, r) : done(r); // flags = a question for you, not an error
      }
      if (op === 'undo') return done(undoAbout());
      if (op === 'save-pending' || op === 'discard-pending') return done(settlePending(op === 'save-pending'));
      if (op === 'dismiss') return dismissUndo(), done({ ok: true });
      return sendJson(res, 400, { error: 'op: set, undo, save-pending, discard-pending or dismiss' });
    }
    // 🎗️ reminders: { op: add | edit | remove, id?, text, time, on, once, letFinish, tags } (D-312…D-314)
    if (url.pathname === '/api/reminders') {
      const op = String(body.op ?? '');
      if (op === 'remove') {
        const gone = removeReminder(id);
        if (!gone) return sendJson(res, 400, { error: 'no such reminder' });
        scheduleRebuild(0);
        return sendJson(res, 200, { ok: true, removed: gone }); // the removed one → Undo = add it again
      }
      const r = op === 'add' ? addReminder(body) : op === 'edit' ? editReminder(id, body) : 'op: add, edit or remove';
      if (typeof r === 'string') return sendJson(res, 400, { error: r });
      scheduleRebuild(0);
      return sendJson(res, 200, { ok: true, reminder: r });
    }
    // 🤐 { mind, on } (D-301, D-489)
    if (url.pathname === '/api/moma/mute') {
      const err = setMuted(String(body.mind ?? ''), body.on === true);
      if (err) return sendJson(res, 400, { error: err });
      scheduleRebuild(0);
      return sendJson(res, 200, { ok: true, muted: state.moma.muted });
    }

    if (url.pathname === '/api/steer') {
      if (body.remove) state.steering = state.steering.filter((n) => n.id !== String(body.remove));
      else {
        const { text, until } = parseSteer(String(body.text ?? ''));
        if (!text) return sendJson(res, 400, { error: 'empty note' });
        state.steering.push({ id: Date.now().toString(36), text, until });
        emit({ type: 'crew:used', how: 'steer', at: Date.now() });
      }
      saveState();
      scheduleRebuild(0);
      return sendJson(res, 200, { ok: true });
    }

    // ---- 🏷️ tags + 🕶️ lenses (Phase 12, wiki/tags.md) ----
    if (url.pathname === '/api/tags') {
      const op = String(body.op ?? '');
      if (op === 'create') {
        const t = createTag(body.name, body.square);
        if (!t) return sendJson(res, 400, { error: 'a tag needs a name (letters, numbers, - or _)' });
        scheduleRebuild(0);
        return sendJson(res, 200, { ok: true, tag: t });
      }
      if (op === 'edit' || op === 'delete') {
        const tagId = String(body.tagId ?? '');
        const err = op === 'edit' ? editTag(tagId, { name: body.name, square: body.square }) : deleteTag(tagId) ? undefined : 'no such tag';
        if (err) return sendJson(res, 400, { error: err });
        scheduleRebuild(0);
        return sendJson(res, 200, { ok: true });
      }
      // an item's own tags. The page sends ids (set); 👽 Lazer sends names: add / remove / set (new ones get its square, D-256)
      const kind = state.tasks[id] ? 'task' : getSnapshot().sessions.some((s) => s.id === id) ? 'session' : undefined;
      if (!kind) return sendJson(res, 400, { error: 'no such task or session' });
      const was = ownTags(id);
      let next: string[];
      if (op === 'set') next = Array.isArray(body.tags) ? body.tags.map(String) : was;
      else if (op === 'change') {
        const names = (k: string): string[] => (Array.isArray(body[k]) ? body[k].map(String) : []);
        const minus = new Set(names('remove').flatMap((n) => findTag(allTags(), n)?.id ?? [])); // removing never makes a tag
        next = [...(Array.isArray(body.set) ? tagIdsFor(names('set'), body.square) : was), ...tagIdsFor(names('add'), body.square)].filter((x) => !minus.has(x));
      } else return sendJson(res, 400, { error: 'bad tag request' });
      setItemTags(id, next);
      scheduleRebuild(0);
      const lens = activeLens();
      const now = ownTags(id);
      return sendJson(res, 200, { ok: true, kind, was: tagNames(was), tags: tagNames(now), hiddenBy: lens && isHidden(id) ? lens.name : undefined });
    }
    if (url.pathname === '/api/lens') {
      const op = String(body.op ?? '');
      if (op === 'switch') {
        // by id (the page) or by name (👽 Lazer, D-257); null / "all" = 🌐 All
        const target = typeof body.name === 'string' ? findLens(body.name) : body.lens === null || body.lens === '' ? null : state.lenses[String(body.lens ?? '')];
        if (target === undefined) {
          const names = Object.values(state.lenses).map((l) => l.name).join(', ');
          return sendJson(res, 400, { error: `no lens called "${body.name ?? body.lens}". Lenses: ${names || 'none yet (they are made on the ⚙ page)'}, or "all"` });
        }
        const before = state.lens;
        switchLens(target?.id ?? null);
        if (before !== state.lens) lensSwitched(); // one crew run on what's visible now (D-252)
        scheduleRebuild(0);
        return sendJson(res, 200, { ok: true, lens: target?.name ?? null });
      }
      // ⚙ live line while you type (D-263): counts over everything, hidden items too
      if (op === 'preview') return sendJson(res, 200, lensPreview(body.expr, getSnapshot()));
      // 👽 make a lens or change its expression by name, no Allow click; the reply carries the old one (D-269)
      if (op === 'set') {
        const r = setLensByName(String(body.name ?? ''), String(body.expr ?? ''), Array.isArray(body.newItemsGet) ? body.newItemsGet.map(String) : undefined);
        if (typeof r === 'string') return sendJson(res, 400, { error: r });
        if (state.lens === r.lens.id) lensSwitched();
        scheduleRebuild(0);
        return sendJson(res, 200, { ok: true, name: r.lens.name, created: r.created, was: r.was, now: exprText(r.lens) });
      }
      if (op === 'save') {
        const r = saveLens(body.lens);
        if (typeof r === 'string') return sendJson(res, 400, { error: r });
        if (state.lens === r.id) lensSwitched(); // the lens you're in changed → what you see changed
        scheduleRebuild(0);
        return sendJson(res, 200, { ok: true, lens: r });
      }
      if (op === 'delete') {
        const was = state.lens;
        if (!deleteLens(String(body.id ?? ''))) return sendJson(res, 400, { error: 'no such lens' });
        if (was !== state.lens) lensSwitched();
        scheduleRebuild(0);
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 400, { error: 'bad lens request' });
    }

    // ---- 🧠 blind spots (D-274…D-277): Lazer (no Allow click, D-283) and the ⚙ list ----
    if (url.pathname === '/api/spots') {
      const op = String(body.op ?? '');
      const from = Array.isArray(body.from) ? body.from.map(String).slice(0, 50) : [];
      if (op === 'tidy') {
        const r = await tidySpots(state.settings.momaModel);
        scheduleRebuild(0);
        return sendJson(res, r.ok ? 200 : 400, r);
      }
      const r =
        op === 'add' ? addSpot(body.text, body.force === true)
        : op === 'edit' ? editSpot(id, body.text)
        : op === 'merge' ? mergeSpots(id, from, body.text)
        : op === 'delete' ? { ok: deleteSpot(id) }
        : op === 'improve' || op === 'unimprove' ? { ok: improveSpot(id, op === 'improve') }
        : op === 'undo' ? { ok: undoTidy() }
        : { ok: false, error: 'bad op' };
      scheduleRebuild(0);
      return sendJson(res, r.ok ? 200 : 400, { ...r, hidden: state.settings.hideBlindSpots }); // 🙈 Lazer is told to keep quiet
    }

    if (url.pathname === '/api/flash') {
      execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(REPO_DIR, 'server', 'flash.ps1')], { timeout: 10_000, windowsHide: true }, () => {});
      return sendJson(res, 200, { ok: true });
    }

    if (!known) return sendJson(res, 404, { error: 'unknown session' });

    // 📦 a session's ONE task (D-135): taskId = an open task's id, or null to clear
    if (url.pathname === '/api/session/task') {
      const taskId = body.taskId === null || body.taskId === '' ? null : String(body.taskId ?? '');
      if (!setSessionTask(id, taskId)) return sendJson(res, 400, { error: 'no such open task' });
      scheduleRebuild(0);
      return sendJson(res, 200, { ok: true });
    }

    // 🌰 Request recap: now, even while Moma's auto switch is off (D-566)
    if (url.pathname === '/api/session/recap') {
      requestRecap(id);
      return sendJson(res, 200, { ok: true });
    }

    const m = meta(id);

    if (url.pathname === '/api/archive') {
      if (body.unarchive) {
        if (m.archived?.reason === 'done') dropWin(id); // undone the same day → not a win (D-152)
        delete m.archived;
        delete state.ledger[id]; // it's open again; a new entry comes with the next archive
      } else {
        // sessions are archived in VSCode — we only read its list (never write it), so an archive here would be a lie
        return sendJson(res, 400, { error: 'Archive sessions in VSCode: VS-Stagent picks it up (and counts it as a win).' });
      }
    } else if (url.pathname === '/api/ledger') {
      if (!editFocus(state.ledger[id], body.focusMin)) return sendJson(res, 400, { error: 'whole minutes please' });
    } else if (url.pathname === '/api/priority') {
      const p = Number(body.priority);
      if (!Number.isInteger(p) || Math.abs(p) > 1_000_000) return sendJson(res, 400, { error: 'integer please' });
      m.priority = p;
      emitPrioritySet(id, p);
    } else if (url.pathname === '/api/session/learning') {
      m.learning = body.on === true || undefined; // ☑️ new to me (D-272)
    } else if (url.pathname === '/api/session/feel') {
      m.feel = body.feel === 'ugh' || body.feel === 'like' ? body.feel : undefined; // 🥪 only you tap it (D-774)
    } else if (url.pathname === '/api/session/note') {
      setSessionNote(id, body.text); // 📍 D-413
    } else if (url.pathname === '/api/seen') {
      m.lastLookedAt = Date.now();
    } else return sendJson(res, 404, { error: 'not found' });

    saveState();
    scheduleRebuild(0);
    return sendJson(res, 200, { ok: true });
  }

  if (url.pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'not found' });
  serveStatic(url.pathname, res);
}

/** "Backend work before 15:00" / "… until 15:00" / "… @15:00" → note + expiry today (or tomorrow if past). */
function parseSteer(raw: string): { text: string; until?: number } {
  const text = raw.trim().slice(0, 140);
  const m = text.match(/(?:\buntil\b|@)\s*(\d{1,2})[:.h](\d{2})\s*$/i);
  if (!m) return { text };
  const d = new Date();
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
  return { text: text.slice(0, m.index).trim() || text, until: d.getTime() };
}

// PID file lets start-vs-stagent.sh stop an old server (old code silently swallowing hooks = confusing)
const PID_FILE = path.join(DATA_DIR, 'server.pid');
const EXIT_PORT_BUSY = 3; // scripts/keep-running.mjs doesn't try again on this one
server.on('error', (e: NodeJS.ErrnoException) => {
  if (e.code === 'EADDRINUSE') console.error(`Port ${PORT} is busy — another VS-Stagent? Re-run ./start-vs-stagent.sh (it stops the old one).`);
  else console.error(e);
  process.exit(e.code === 'EADDRINUSE' ? EXIT_PORT_BUSY : 1);
});

await Promise.all([rebuild(), startupView()]);
setInterval(() => void scheduledTick(getSnapshot()).then((moved) => moved && scheduleRebuild(0)), 5_000); // ⏰ messages for later
server.listen(PORT, '127.0.0.1', () => {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(PID_FILE, String(process.pid));
  console.log(`VS-Stagent → http://127.0.0.1:${PORT}  (${getSnapshot().sessions.length} sessions)`);
  sayHello(view()); // 👋 (Phase 31)
  trayStep(view(), () => void quit());
});
const cleanup = () => {
  flushLogs(); // 🪵 a log still in its Undo window is kept, not lost
  try {
    saveStateNow(); // …and so is its count (a normal save waits 500 ms, longer than we live now)
  } catch {}
  try {
    if (fs.readFileSync(PID_FILE, 'utf8') === String(process.pid)) fs.unlinkSync(PID_FILE);
  } catch {}
  process.exit(0);
};
/** stop-vs-stagent, or a restart: save, close the hosted Claude runs, go. Exit code 0 = keep-running.mjs stays down too. */
async function quit(): Promise<void> {
  stopTray();
  releasePermissions();
  stopMoma();
  restartLazer();
  restartRetrox();
  await new Promise((resolve) => setTimeout(resolve, 1700)); // Lazer / Retrox are killed 1.5 s after their input closes
  cleanup();
}
process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
