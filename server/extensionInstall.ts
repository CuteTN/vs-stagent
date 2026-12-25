import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ExtensionView } from '../shared/vscode.ts';
import { DIST_DIR, REPO_DIR } from './paths.ts';
import { cliPath, EDITIONS, type Edition } from './vscode.ts';

// 🧩 ⚙ → VS Code (Phase 34): puts our extension into VS Code, or takes it out. Only when you click; VS Code's own command
// line does it, so it shows in VS Code's list of extensions like any other.

const NAMES: Record<Edition, string> = { stable: 'VS Code', insiders: 'VS Code Insiders' };
const HOMES: Record<Edition, string> = { stable: '.vscode', insiders: '.vscode-insiders' };
const VSIX = path.join(DIST_DIR, 'vs-stagent.vsix'); // `npm run build` makes it

const manifest = (): { publisher: string; name: string; version: string } => JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'vscode-extension', 'package.json'), 'utf8'));
const extensionId = () => `${manifest().publisher}.${manifest().name}`;

/** VS Code's own list of what's installed */
function installedVersion(edition: Edition): string | undefined {
  try {
    const list = JSON.parse(fs.readFileSync(path.join(os.homedir(), HOMES[edition], 'extensions', 'extensions.json'), 'utf8')) as { identifier?: { id?: string }; version?: string }[];
    return list.find((x) => x.identifier?.id?.toLowerCase() === extensionId())?.version;
  } catch {
    return undefined;
  }
}

export const extensionView = (): ExtensionView => ({
  version: manifest().version,
  editions: (Object.keys(EDITIONS) as Edition[]).filter((edition) => cliPath(edition)).map((edition) => ({ edition, name: NAMES[edition], installed: installedVersion(edition) })),
});

function runCli(edition: Edition, args: string[]): Promise<string | undefined> {
  const line = [cliPath(edition)!, ...args].map((part) => `"${part}"`).join(' ');
  return new Promise((resolve) =>
    // a .cmd needs cmd.exe; every part of the line is ours, nothing comes from the page
    execFile('cmd.exe', ['/d', '/s', '/c', `"${line}"`], { windowsHide: true, windowsVerbatimArguments: true, timeout: 60_000 }, (err, out, problem) => resolve(err ? (problem || out || err.message).trim().slice(0, 300) : undefined)),
  );
}

export async function setExtension(edition: unknown, on: boolean): Promise<ExtensionView & { error?: string }> {
  const known = extensionView().editions.find((e) => e.edition === edition);
  if (!known) return { ...extensionView(), error: 'That VS Code isn’t on this PC.' };
  if (on && !fs.existsSync(VSIX)) return { ...extensionView(), error: 'The extension isn’t built yet. Restart VS-Stagent, then try again.' };
  const error = await runCli(known.edition, on ? ['--install-extension', VSIX, '--force'] : ['--uninstall-extension', extensionId()]);
  return { ...extensionView(), ...(error ? { error } : {}) };
}
