import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './paths.ts';
import { writeFileSafely } from './safeFile.ts';

// 🛸 The last 20 crew / Moma inputs, exactly as sent (D-351), so a bad ranking can be checked afterwards.
// Its own file in the data folder: one input can be tens of kB, too big for state.json.

const FILE = path.join(DATA_DIR, 'crew-inputs.json');
const KEEP = 20;

export interface InputLine {
  at: number;
  kind: 'crew' | 'debate' | 'heckle' | 'recap';
  model: string;
  text: string;
}

export function readInputs(): InputLine[] {
  try {
    const x = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return Array.isArray(x) ? x : [];
  } catch {
    return [];
  }
}

/**
 * One line per run (the 4 minds get the same text, so a crew run is logged once). Newest first.
 * 20 per kind: recaps come with every new session message, they'd push the crew's inputs out otherwise.
 */
export function logInput(kind: InputLine['kind'], model: string, text: string): void {
  try {
    const seen: Record<string, number> = {};
    const keep = [{ at: Date.now(), kind, model, text }, ...readInputs()].filter((x) => (seen[x.kind] = (seen[x.kind] ?? 0) + 1) <= KEEP);
    fs.mkdirSync(DATA_DIR, { recursive: true });
    writeFileSafely(FILE, JSON.stringify(keep, null, 1));
  } catch (e) {
    console.warn(`[inputs] couldn't write: ${(e as Error).message}`);
  }
}
