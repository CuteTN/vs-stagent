import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CLAUDE_DIR = process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude');
export const SESSIONS_DIR = path.join(CLAUDE_DIR, 'sessions'); // live sessions: <pid>.json
export const PROJECTS_DIR = path.join(CLAUDE_DIR, 'projects'); // transcripts: <slug>/<sessionId>.jsonl
export const IDE_DIR = path.join(CLAUDE_DIR, 'ide'); // one <port>.lock per VSCode window

export const REPO_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCAL_APPDATA = process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local');
/** Your data (D-198): queue meta, tasks, wins, settings, logs — never inside the app folder, so the app can be zipped or cleaned safely. */
export const DATA_DIR = process.env.VS_STAGENT_DATA ?? path.join(LOCAL_APPDATA, 'VS-Stagent');
/** 👽 Lazer's own folder → its own Claude memory (D-49), next to your data (D-198). */
export const LAZER_HOME = path.join(DATA_DIR, 'lazer');
/** 🪬 Retrox's own folder, like Lazer's (D-505): his persona, his chats, his memory. */
export const RETROX_HOME = path.join(DATA_DIR, 'retrox');
/** ♾️ Redox, global from the start (D-518): the router skill every session can load. Its content never goes into this repo. */
export const SKILLS_DIR = path.join(CLAUDE_DIR, 'skills');
export const REDOX_DIR = path.join(SKILLS_DIR, 'redox');
/** ♾️ one profile = a skill of its own next to the router, `redox-<name>` (D-587, D-597) */
export const profileDir = (name: string) => path.join(SKILLS_DIR, `redox-${name}`);
export const DIST_DIR = path.join(REPO_DIR, 'dist');

// where they lived before Phase 10 (server/migrate.ts moves them once)
export const OLD_DATA_DIR = path.join(REPO_DIR, '.data');
export const OLD_LAZER_HOME = path.join(os.homedir(), 'vs-stagent', 'lazer');

/** Claude's folder name for a working directory under ~/.claude/projects */
export const projectSlug = (dir: string) => dir.replace(/[^A-Za-z0-9]/g, '-');

export const PORT = Number(process.env.PORT ?? 4777);
