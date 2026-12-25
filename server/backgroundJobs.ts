import fs from 'node:fs';

// ⏳ The background jobs a live session waits on (D-150, D-1182…D-1184), from its transcript.
// Every line counts: a job's start is one line, and a single later line (a big tool result, a picture) can weigh
// megabytes, so the start is soon far from the end of the file. So each open session's transcript is read once from
// its first byte, then only what was added since.

export interface BackgroundJobs {
  running: Map<string, number>; // job id → started at
  lastEndedAt?: number;
}

interface Reader extends BackgroundJobs {
  readTo: number; // bytes read
  halfLine: Buffer[]; // the last line, not finished yet
}

const CHUNK = 4 * 1024 * 1024;
const NEWLINE = 10;
/** only lines with one of these are parsed: the rest can't start or end a job */
const MARKS = ['"backgroundTaskId"', '"async_launched"', '"resumedAgentId"', '"timeoutMs"', '"task_id"', '"shell_id"', '<task-notification>'].map((mark) => Buffer.from(mark));
const hasMark = (bytes: Buffer) => MARKS.some((mark) => bytes.includes(mark));

const readers = new Map<string, Reader>();
let reading: Promise<unknown> = Promise.resolve();

/** The jobs of these transcripts (the open sessions'); every other one is forgotten. */
export function readBackgroundJobs(files: string[]): Promise<Map<string, BackgroundJobs>> {
  const next = reading.then(async () => {
    for (const known of [...readers.keys()]) if (!files.includes(known)) readers.delete(known);
    await Promise.all(files.map((file) => readOn(file).catch(() => {}))); // vanished or locked: the next look tries again
    return new Map<string, BackgroundJobs>(readers);
  });
  reading = next;
  return next;
}

async function readOn(file: string): Promise<void> {
  const { size } = await fs.promises.stat(file);
  let reader = readers.get(file);
  if (!reader || size < reader.readTo) readers.set(file, (reader = { running: new Map(), readTo: 0, halfLine: [] })); // new, or written anew
  if (size === reader.readTo) return;
  const handle = await fs.promises.open(file, 'r');
  try {
    while (reader.readTo < size) {
      const chunk = Buffer.allocUnsafe(Math.min(CHUNK, size - reader.readTo));
      const { bytesRead } = await handle.read(chunk, 0, chunk.length, reader.readTo);
      if (!bytesRead) return;
      reader.readTo += bytesRead;
      readChunk(reader, chunk.subarray(0, bytesRead));
    }
  } finally {
    await handle.close();
  }
}

function readChunk(reader: Reader, chunk: Buffer): void {
  const lastNewline = chunk.lastIndexOf(NEWLINE);
  if (lastNewline < 0) {
    reader.halfLine.push(chunk);
    return;
  }
  const whole = Buffer.concat([...reader.halfLine, chunk.subarray(0, lastNewline)]);
  reader.halfLine = [Buffer.from(chunk.subarray(lastNewline + 1))]; // a copy: don't keep the whole chunk in memory
  if (!hasMark(whole)) return;
  for (let start = 0; start < whole.length; ) {
    const newline = whole.indexOf(NEWLINE, start);
    const end = newline < 0 ? whole.length : newline;
    const line = whole.subarray(start, end);
    start = end + 1;
    if (!hasMark(line)) continue;
    try {
      followJobs(reader, JSON.parse(line.toString('utf8')));
    } catch {
      /* not a line we know */
    }
  }
}

/** One transcript line: did it start or end a job? */
function followJobs(jobs: BackgroundJobs, line: any): void {
  if (line?.type !== 'user' && line?.type !== 'queue-operation' && line?.type !== 'attachment') return; // Claude's own words can quote a notification
  const at = Date.parse(line.timestamp) || Date.now();
  const result = line.toolUseResult;
  if (result && typeof result === 'object') {
    const started = startedJob(result);
    if (started) jobs.running.set(started, at);
    const stopped = result.task_id ?? result.shell_id; // TaskStop / KillShell: no notification follows
    if (typeof stopped === 'string') jobs.running.delete(stopped);
    return;
  }
  const text = typeof line.content === 'string' ? line.content : typeof line.message?.content === 'string' ? line.message.content : line.attachment?.prompt;
  if (typeof text !== 'string') return;
  for (const [, notification] of text.matchAll(/<task-notification>([\s\S]*?)<\/task-notification>/g)) {
    if (!notification.includes('<status>')) continue; // only news from a job that goes on
    for (const [, ended] of notification.matchAll(/<task-id>([\w-]+)<\/task-id>/g)) if (jobs.running.delete(ended)) jobs.lastEndedAt = at; // one can name several
  }
}

function startedJob(result: any): string | undefined {
  const id =
    result.backgroundTaskId ?? // a command
    (result.status === 'async_launched' ? result.agentId : undefined) ?? // an agent
    result.resumedAgentId ?? // an agent that got a new message
    (typeof result.timeoutMs === 'number' ? result.taskId : undefined); // Monitor
  return typeof id === 'string' ? id : undefined;
}
