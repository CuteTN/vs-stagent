import { LAZER_HOME, OLD_LAZER_HOME, RETROX_HOME } from './paths.ts';
import { state } from './state.ts';

// 👽 🪬 Our own hosted agents (D-556): VS-Stagent ignores their events — not a queue item, no recaps,
// no activity (focus time, energy, wins). Their cost is counted where they run (📊 Bills, D-540).
const OWN_AGENTS: { homes: string[]; ids: () => (string | undefined)[] }[] = [
  { homes: [LAZER_HOME, OLD_LAZER_HOME], ids: () => [state.lazer?.sessionId] }, // old chats keep their old folder
  { homes: [RETROX_HOME], ids: () => Object.values(state.retrox?.retros ?? {}).map((r) => r.sessionId) }, // one chat per retro
];

const under = (cwd: string, home: string) => cwd.toLowerCase().startsWith(home.toLowerCase());

/** By session id (the live one) or by working folder (every chat it ever had). */
export function isOwnAgent(id?: string, cwd?: string): boolean {
  return OWN_AGENTS.some((a) => (!!id && a.ids().includes(id)) || (!!cwd && a.homes.some((h) => under(cwd, h))));
}
