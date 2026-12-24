import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CLAUDE_DIR, DATA_DIR, LAZER_HOME, SESSIONS_DIR } from './paths.ts';

// 📱 🚪 Which files may leave this PC for the phone (Phase 33c, D-1153, D-1154). Every file route goes through `locate`:
// only inside the folder it's given, never through a link that leads out of it, never a file that holds secrets.
// Checked on the real path Windows gives back, so another spelling of the same file (ENV~1, a link, other case) is the same file.

export type Refusal = 'gone' | 'outside' | 'secret';
export interface Located {
  real: string; // the file or folder itself, links followed
  relative: string; // as the phone names it, with /
  stats: fs.Stats;
}

/** `inner` is `outer` or something in it */
export function isWithin(outer: string, inner: string): boolean {
  const relative = path.relative(outer, inner);
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

// ---- secrets --------------------------------------------------------------------------------------------------------

const SECRET_FOLDERS = new Set(['.git', '.ssh', '.gnupg', '.aws', '.azure', '.kube', '.docker', '.gcloud', 'gcloud', '.vault', '.password-store', '.secrets', 'secrets']);
const SECRET_NAMES = new Set(['.envrc', '.npmrc', '.yarnrc.yml', '.netrc', '_netrc', '.pypirc', '.pgpass', 'pgpass.conf', '.my.cnf', '.htpasswd', '.dockercfg', '.vault-token', '.terraformrc', '.git-credentials', '.claude.json', '.mcp.json', 'settings.local.json', 'local.settings.json', 'nuget.config', 'wp-config.php']);
const SECRET_ENDINGS = /\.(pem|key|p8|p12|pfx|ppk|jks|keystore|kdbx?|gpg|ovpn|tfvars|tfstate|env)$/;
const ENV_FILE = /^\.+env([._-].*)?$/;
const ENV_EXAMPLE = /^\.env[._-](example|sample|template|dist)$/;
const SSH_KEY = /^id_(rsa|dsa|ecdsa|ed25519|xmss)(_sk)?([._-].*)?(?<!\.pub)$/;
// a word like "password" only counts in files that hold data: password-input.tsx is code you want to read
const SECRET_WORD = /(^|[._\s-])(secrets?|credentials?|passwords?|passwd|token|api[_-]?keys?|private[_-]?key|service[_-]?account)([._\s-]|$)/;
const DATA_ENDING = /(^[^.]*|\.(json|jsonc|json5|ya?ml|toml|ini|cfg|conf|config|properties|xml|txt|csv|tsv|env|md))$/;
const COPY_ENDING = /(\.(bak|backup|old|orig|save|copy|tmp|sw[a-p])|~|\s*\(\d+\)| - copy)$/;

/** does this one name (a file or a folder) say it holds secrets? */
export function secretName(raw: string): boolean {
  let name = raw.toLowerCase();
  while (COPY_ENDING.test(name)) name = name.replace(COPY_ENDING, ''); // server.key.bak holds what server.key held
  if (SECRET_FOLDERS.has(name) || SECRET_NAMES.has(name)) return true;
  if (ENV_FILE.test(name)) return !ENV_EXAMPLE.test(name);
  return SECRET_ENDINGS.test(name) || SSH_KEY.test(name) || (SECRET_WORD.test(name) && DATA_ENDING.test(name));
}

/** a private key pasted into a file with an innocent name */
export const holdsPrivateKey = (text: string): boolean => /-----BEGIN [A-Z0-9 ]*PRIVATE KEY( BLOCK)?-----/.test(text);

const realOr = (file: string): string => {
  try {
    return fs.realpathSync.native(file);
  } catch {
    return file;
  }
};

/** VS-Stagent's own data (the phones' keys, your list) and Claude's logins; 👽 Lazer's folder lives in there and is fine */
function ownSecret(real: string): boolean {
  if (isWithin(realOr(LAZER_HOME), real)) return false;
  return [DATA_DIR, SESSIONS_DIR, path.join(CLAUDE_DIR, 'settings.json')].some((secret) => isWithin(realOr(secret), real));
}

// ---- the folder a session works in ----------------------------------------------------------------------------------

/** A session opened in a whole drive, or in your user folder (or above it), would open far more than a project: no files */
export function rootRefused(folder: string): boolean {
  if (!folder || !path.isAbsolute(folder)) return true;
  const real = realOr(path.resolve(folder));
  if (path.parse(real).root === real || isWithin(real, realOr(os.homedir()))) return true;
  return real.split(path.sep).some((part) => part.startsWith('.') && SECRET_FOLDERS.has(part.toLowerCase()));
}

// ---- one file or folder ---------------------------------------------------------------------------------------------

const BAD_PART = /[:*?"<>|\u0000-\u001f]|[. ]$/; // ":" also names a drive, or a hidden stream of a file (.env::$DATA)
const DEVICE = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)(\.|$)/i;

/** `wanted` comes from the phone: a path inside `root`, with / or \ */
export async function locate(root: string, wanted: string): Promise<Located | { refused: Refusal }> {
  if (rootRefused(root) || wanted.length > 2_000) return { refused: 'gone' };
  const parts = wanted.split(/[\\/]+/).filter((part) => part && part !== '.');
  if (parts.includes('..')) return { refused: 'outside' };
  if (parts.some((part) => BAD_PART.test(part) || DEVICE.test(part))) return { refused: 'gone' };
  if (parts.some(secretName)) return { refused: 'secret' };
  try {
    const realRoot = await realpath(root);
    const real = await realpath(path.join(realRoot, ...parts));
    if (!isWithin(realRoot, real)) return { refused: 'outside' };
    if (path.relative(realRoot, real).split(path.sep).some(secretName) || ownSecret(real)) return { refused: 'secret' };
    return { real, relative: parts.join('/'), stats: await fs.promises.stat(real) };
  } catch {
    return { refused: 'gone' }; // not there, or Windows won't let us read it
  }
}

/** the native one: it also turns short names (ENV~1) back into the long ones */
const realpath = (file: string) => new Promise<string>((resolve, reject) => fs.realpath.native(file, (error, real) => (error ? reject(error) : resolve(real))));
