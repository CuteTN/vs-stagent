import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PORT } from './paths.ts';

// 📱 Tailscale (Phase 29b, D-1064, D-1079). Tailscale puts your PC and your phone on one private network; `tailscale
// serve` gives VS-Stagent a real https address on it (https://<pc>.<tailnet>.ts.net) and hands those requests to our one
// 127.0.0.1 listener, with that name as their Host. Node never listens anywhere else (D-1074). This file only asks
// the Tailscale CLI questions; it never changes your Tailscale settings, except [Turn on] = `tailscale serve`.
// 🧪 VS_STAGENT_PHONE_HOST=<name> pretends Tailscale serves that name (tests, no Tailscale needed).

export interface TailscaleView {
  installed: boolean;
  running: boolean; // signed in and connected
  host?: string; // this PC's name on your tailnet, e.g. stagent.tail1234.ts.net
  serving: boolean; // `tailscale serve` sends https://<host> to us
  error?: string;
  fake?: boolean; // 🧪 VS_STAGENT_PHONE_HOST
}

const FAKE = process.env.VS_STAGENT_PHONE_HOST?.toLowerCase();
const CANDIDATES = [path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Tailscale', 'tailscale.exe'), path.join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Tailscale', 'tailscale.exe')];
const CACHE_MS = 30_000;

let cached: { at: number; view: TailscaleView } | undefined;

function exe(): string | undefined {
  return CANDIDATES.find((p) => fs.existsSync(p));
}

function run(args: string[], timeout = 8000): Promise<{ ok: boolean; out: string; err: string }> {
  const bin = exe();
  if (!bin) return Promise.resolve({ ok: false, out: '', err: 'Tailscale is not installed' });
  return new Promise((resolve) => execFile(bin, args, { timeout, windowsHide: true }, (e, out, err) => resolve({ ok: !e, out: String(out), err: String(err || e?.message || '') })));
}

/** does `tailscale serve status --json` send this host's https to our port? */
export function servesUs(statusJson: string, host: string, port = PORT): boolean {
  try {
    const j = JSON.parse(statusJson || '{}');
    const web = j.Web?.[`${host}:443`]?.Handlers ?? {};
    return Object.values(web).some((h) => /^(?:https?:\/\/)?(?:127\.0\.0\.1|localhost):(\d+)\/?$/.exec(String((h as { Proxy?: string }).Proxy ?? ''))?.[1] === String(port));
  } catch {
    return false;
  }
}

/** what Tailscale looks like right now (asked at most every 30 s; `fresh` asks now) */
export async function tailscaleView(fresh = false): Promise<TailscaleView> {
  if (FAKE) return { installed: true, running: true, host: FAKE, serving: true, fake: true };
  if (!fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.view;
  let view: TailscaleView;
  if (!exe()) view = { installed: false, running: false, serving: false };
  else {
    const st = await run(['status', '--json']);
    let host: string | undefined, running = false;
    try {
      const j = JSON.parse(st.out || '{}');
      running = j.BackendState === 'Running';
      host = String(j.Self?.DNSName ?? '').replace(/\.$/, '').toLowerCase() || undefined;
    } catch {
      /* not signed in yet, or an old CLI */
    }
    const sv = running && host ? await run(['serve', 'status', '--json']) : undefined;
    view = { installed: true, running, host, serving: !!(sv && host && servesUs(sv.out, host)), ...(st.ok ? {} : { error: st.err.trim().slice(0, 300) }) };
  }
  cached = { at: Date.now(), view };
  return view;
}

/** the name the phone's requests carry as their Host, if Tailscale serves us (else nothing is the phone) */
export function phoneHost(): string | undefined {
  if (FAKE) return FAKE;
  const v = cached?.view;
  return v?.running && v.serving ? v.host : undefined;
}

/** what [Turn on] says back: done, or why not in words you can act on */
export type ServeResult =
  | { ok: true }
  | { ok: false; kind: 'enable'; url: string } // Tailscale wants your OK on its website first (HTTPS for your tailnet)
  | { ok: false; kind: 'admin'; said: string } // Windows refused: run the command in an admin terminal
  | { ok: false; kind: 'other'; said: string }; // anything else: Tailscale's own words

let pending: ChildProcess | undefined;

/** read Tailscale's answer: a link to approve it, a "no permission", or something else */
export function serveAnswer(text: string): ServeResult {
  const url = /https:\/\/login\.tailscale\.com\/\S+/.exec(text)?.[0];
  if (url) return { ok: false, kind: 'enable', url };
  const said = text.replace(/\s+/g, ' ').trim().slice(0, 400);
  if (/access (is )?denied|permission|operator|elevat|administrator/i.test(text)) return { ok: false, kind: 'admin', said };
  return { ok: false, kind: 'other', said: said || 'Tailscale gave no reason.' };
}

/** [Turn on]: `tailscale serve --bg <port>` = https://<host> → http://127.0.0.1:<port>, kept across restarts.
 *  When your tailnet has no HTTPS yet, Tailscale prints a link to switch it on and WAITS: we hand the link to the page
 *  right away and let the command keep waiting (10 min), so it finishes by itself once you click Enable there. */
export async function turnOnServe(onDone?: () => void): Promise<ServeResult> {
  if (FAKE) return { ok: true };
  const bin = exe();
  if (!bin) return { ok: false, kind: 'other', said: 'Tailscale is not installed.' };
  pending?.kill();
  return new Promise((resolve) => {
    let text = '';
    let answered = false;
    const answer = (r: ServeResult) => {
      if (!answered) (answered = true), resolve(r);
    };
    const p = spawn(bin, ['serve', '--bg', String(PORT)], { windowsHide: true });
    pending = p;
    const giveUp = setTimeout(() => p.kill(), 10 * 60_000);
    const read = (d: Buffer) => {
      text += d.toString();
      const r = serveAnswer(text);
      if (r.ok === false && r.kind === 'enable') answer(r);
    };
    p.stdout.on('data', read);
    p.stderr.on('data', read);
    p.on('error', (e) => answer({ ok: false, kind: 'other', said: e.message }));
    p.on('close', (code) => {
      clearTimeout(giveUp);
      if (pending === p) pending = undefined;
      void tailscaleView(true).then(() => onDone?.());
      answer(code === 0 ? { ok: true } : serveAnswer(text));
    });
    setTimeout(() => answer(serveAnswer(text || 'Tailscale is taking long to answer. Try again in a minute.')), 20_000);
  });
}

/** the phone's name on your tailnet, from the address `tailscale serve` forwarded (X-Forwarded-For) */
export async function deviceName(ip: string | undefined): Promise<string | undefined> {
  if (!ip || FAKE || !/^[\d.:a-f]+$/i.test(ip)) return undefined;
  const r = await run(['whois', '--json', ip]);
  try {
    const j = JSON.parse(r.out || '{}');
    return String(j.Node?.ComputedName || j.Node?.Hostinfo?.Hostname || j.Node?.Name || '').replace(/\.$/, '') || undefined;
  } catch {
    return undefined;
  }
}

/** the command to run by hand if [Turn on] can't (shown on the page) */
export const SERVE_COMMAND = `tailscale serve --bg ${PORT}`;
