# 🔧 Technical notes, for whoever builds on this next

> **TL;DR** One Node process (`server/`, run by tsx, no framework) watches `~/.claude`, takes Claude Code hooks,
> runs Moma / Lazer through the `claude` CLI, and serves a React page (`web/`, built by Vite into `dist/`). The page
> gets one live snapshot over SSE and sends every change as `POST /api/...`. The URL is the page's state. This page
> lists how things fit, the rules the code follows, and the traps that already cost someone an afternoon.
> Design (why it's built this way): [architecture.md](architecture.md). Facts about Claude Code's files: [data-sources.md](data-sources.md).

## Run, build, check

| What | Command | Notes |
|---|---|---|
| Start | `start-vs-stagent.cmd` (background) or `./start-vs-stagent.sh` | serves `http://127.0.0.1:4777` |
| Server only | `npm run server` | `tsx server/index.ts`, no watch: **restart after any `server/` or `shared/` change** |
| Page | `npm run build` | **the page is built**: a `web/` change, a 🚩 flag or a quiz edit shows only after a build |
| Hot page | `npm run dev:web` | Vite on :4778, `/api` proxied to the running server |
| Types | `npx tsc -p . --noEmit` | one tsconfig for web + server + shared, `strict` |
| Quiz check | `npx tsx scripts/check-quizzes.ts` (`--hashes`) | runs as npm `prebuild`: a broken quiz fails the build |

Environment: `PORT` (4777), `VS_STAGENT_DATA` (data folder), `CLAUDE_CONFIG_DIR` (`~/.claude`). For experiments,
run a second server with its own `PORT` and `VS_STAGENT_DATA`: never test against someone's real queue.

## Layout

| Folder | What lives there |
|---|---|
| `server/` | `index.ts` = HTTP + SSE + every `/api` route · `store.ts` builds the snapshot (`rebuild()`) · `state.ts` = everything saved (`state.json`) · `hooks.ts` hook intake · `live.ts` / `transcripts.ts` / `agents.ts` read `~/.claude` · `moma.ts` scoring + recaps · `lazer*.ts` the chat · `retrox.ts` 🪬 retros + ♾️ Redox writes (router + one skill per profile, tag-based suggestions) · `coach.ts` wins, breaks · `nudges.ts` / `reminders.ts` / `blockers.ts` / `daysoff.ts` cards · `jump.ts` + `*.ps1` window focus |
| `shared/` | types and pure logic both sides import: `types.ts` (the `Snapshot`), `settings.ts`, `tags.ts` (lens rules), `when.ts` (dates in words), `features.ts` (🚩 flags) |
| `web/` | `App.tsx` (header, Queue, item cards, keys) · one file per tab / feature · `bits.tsx` small shared pieces · `router.ts` URLs · `pondSim.ts` the Pond world · `styles.css` everything visual |
| `web/quizzes/` | the quiz bank as plain `.ts` data (see [quizzes.md](quizzes.md)) |
| `scripts/` | `install-hooks.mjs`, `stagent.mjs` (start / stop), `check-quizzes.ts` |
| `wiki/` | design, decisions (`D-…`), roadmap; this page |

Your data never lives in the app folder: `%LOCALAPPDATA%\VS-Stagent` (`server/paths.ts`). Delete the app freely.

## Data flow

1. Claude Code fires a hook → `POST` to the server (`hooks.ts`), which always answers `{}` so it never changes Claude's behaviour.
2. The server merges hooks, `~/.claude` files and its saved state into one `Snapshot` (`store.ts`, `rebuild()`) and pushes it on `/api/events` (SSE).
3. `App.tsx` keeps the latest snapshot; every component reads from it. No client-side cache, no second source of truth.
4. A click → `post('/api/...')` (`web/bits.tsx`) → the server changes its state → the next snapshot shows it. Optimistic UI only where a wait would feel broken (settings, quiz verify).
5. 🎭 Demo mode (the tour): `post` blocks everything except `/api/here`; the page draws `demo.ts` data instead.

## Page conventions

- **The URL is the state.** `/queue/<item>`, `/guide/<section>`, `/settings/<section>`, `/calendar/<day>`, `/quizzes`… A refresh or a new browser tab rebuilds the page from the URL alone; the server answers any path with `index.html`.
- **Every navigation is an `<a href>`**: `<NavLink href={href(tab, ref)} onGo={…}>` (`web/NavLink.tsx`). A plain click stays a single-page move (`onGo` adds the extras: select, scroll, close a popup); Ctrl / ⌘ / middle click open a new tab. `href()` / `itemHref()` in `router.ts` build every URL. Actions (Done, Archive, Start tour) stay `<button>`; a row or card you *select* is not a link either (it holds buttons, and links can't).
- **Look**: neumorphism from three CSS variables, `--raised`, `--raised-sm`, `--pressed`, on `var(--bg)`. Every theme just swaps the variables. Highlight with an outline or a shadow, never by scaling.
- **Motion**: things that appear grow open (height) and fade in, never snap the layout; tooltips open above the cursor (`TooltipLayer` in `bits.tsx` takes over every `title`). Animations stay on: don't gate them on `prefers-reduced-motion`.
- **Scrolling to something**: `glideTo(el)` (`bits.tsx`), not `scrollIntoView({behavior:'smooth'})`: Chrome / Edge turn that into a jump when Windows animation effects are off.
- **Dropdowns**: `NeuSelect` (`bits.tsx`), not `<select>`: the OS draws a native select's list and ignores the theme.
- **Asking first**: `confirmThen(text, yes)` for Done / Archive / Delete. Toasts, Lazer hand-offs, quizzes and more travel as `window` CustomEvents named `stagent:*` (grep for them; `App.tsx` listens to most).
- **Emoji**: use ⚠️ (with its variation selector), never the bare ⚠ glyph. Dark silhouettes (🔌 🕶️) go through `outlineDark()`.
- **UI text** never shows internal ids (`D-123`, `Q-AB`) or design notes; the app is meant to be shared.

## Server conventions

- Saved data = `state.ts` (`state` + `saveState()` → `state.json` in the data folder), plus a few logs next to it (`hooks.log`, `audit/`, `crew-inputs.json`). Never copy transcripts.
- Moma, the crew, Lazer and Retrox are `claude` CLI runs on the user's own login (`claudeBin.ts`, `lazer.ts`, `retrox.ts`). Moma and Retrox always run with `--strict-mcp-config` (no MCP, ever); Lazer only gets MCP when ⚙ allows it.
- A stream-json run's `total_cost_usd` is a **running total for the process**: count the difference (`costDelta` in `lazer.ts`).
- Our own agents (`ownAgents.ts`): their hooks and chats never become queue items.
- **VSCode Stable and Insiders both work**: never hardcode `code`, `vscode://` or `%APPDATA%\Code`. `server/vscode.ts`
  holds each edition's CLI, URI scheme and data folder; a window's edition comes from its `~/.claude/ide/*.lock`
  (`ideName`), so Jump uses the edition the session runs in (a `vscode://` URI never reaches Insiders).
- `/api/dev/*` routes are development tools, refused unless their 🚩 flag is on.

## 🧨 Danger zone (Phase 21)

`shared/danger.ts` (the 12 kinds + phrases, both sides) · `server/danger.ts` (reset / restore / clear / remove hooks) · `web/Danger.tsx`.
- **Adding something to `state.json`? Give it a kind**: add its key to `STATE_KEYS` and a line to `clearKind()` in `server/danger.ts`, or a clear leaves it behind.
- **A new ⚙ setting?** Add it to its section in `SECTION_KEYS` (`shared/settings.ts`) so that section's ⟲ resets it.
- `/api/danger/*` refuses anything that isn't our page (Origin + `Sec-Fetch-Site`): test it from a browser, or send both headers.
- Moving to the Recycle Bin: `recycle(...paths)` (`server/recycleBin.ts`), one PowerShell run for all of them.
- Test on a copy: `PORT` + `VS_STAGENT_DATA` + `CLAUDE_CONFIG_DIR` pointing at copies, or a clear / remove-hooks hits your real ones.

## 🚩 Feature flags

`shared/features.ts`, plain constants read by both sides. A page flag needs `npm run build`, a server flag a restart.
`verifyQuiz` lets the page **edit source files** (`server/quizDev.ts`): keep it off in anything you share.

## Quizzes in one breath

Bank = `web/quizzes/*.ts`. VS-Stagent questions carry a `guideHash` of their 📖 Guide section (`web/guide-data.ts`); edit
that section and the build fails until each question is re-read (update the hash or mark it `stale`). The dev
verify button rewrites `status` / `verifierComment` inside the file and mirrors it in localStorage until the next
build. **The file can change under you while the developer verifies: edit single questions, don't rewrite files
from an old copy.** `/improve-quiz` (`.claude/skills/`) works through `verifierComment`s. Rules for writing choices:
[quizzes.md](quizzes.md).

## The Pond (`web/pondSim.ts`, `web/Pond.tsx`)

- `buildWorld` lays out the world; `stepWorld` moves every agent: the normal move first, then `quirks()` (per-animal behaviour) overrides it; `layer()` decides draw depth.
- Sprites are emoji drawn to canvas and face **left** natively; positive rotation = nose down for side-facing ones.
- The waterline is wavy (`waveAt`); anything at the surface rides it.
- **Realistic is the rule**: no snapping, no pulling, no lockstep timing; each animal waits and reacts on its own random clock, ease every correction.
- **Test it without the browser**: run the sim headless for a few simulated minutes and flag any agent that moves > 20 px in one frame or goes NaN; then bundle a small canvas page with esbuild and screenshot it with headless Edge (`msedge --headless=new --screenshot`). Look at the picture before calling it done.

## Comments

Say what the code can't: the why, the trap, the decision (with its `D-…` id). Never restate the line.

## Traps already hit

| Trap | Do this |
|---|---|
| A `web/` change "doesn't work" | the page is built: `npm run build`, reload |
| A server change "doesn't work" | no watch mode: restart the server |
| Build fails on 📖 Guide hashes after a text edit | re-read the listed questions, then update `guideHash` (`--hashes`) |
| Smooth scroll jumps on some machines | `glideTo`, see above |
| A link styled as a button loses its centring | buttons centre content by themselves, links don't: `a.nav.<class>` gets `display: inline-grid; place-items: center` |
| A new full-screen layer (popup backdrop) only covers the middle column, the header stays clickable | `styles.css` caps every direct child of `.app` at the page width: add the layer's class to that rule's `:not(…)` list |
| Native `<select>` list is white on a dark theme | `NeuSelect` |
| Shift+click on a link opens a new window | `NavLink shiftIsOurs` when Shift means something on the page (📅 day ranges) |
| AI sessions in Git Bash: backticks / `${}` inside `node -e "…"` get eaten | write the script to a file and run it |
| A hosted agent ignores the `CLAUDE.md` in its folder | without `user` in `--setting-sources` Claude doesn't read it: pass `--append-system-prompt-file` (Retrox does) |
| A test server started with `npx tsx …` in the background survives a stop: the port stays busy | start it with `node --import tsx server/index.ts`, or kill the PID that listens on the port |
