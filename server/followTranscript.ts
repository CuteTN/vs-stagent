import fs from 'node:fs';

// Reads a session's transcript as it grows: the first look takes its last 32 MB, after that only what was added. So a page
// on the phone can ask again and again, also about a transcript of 100 MB.

const FIRST_LOOK_BYTES = 32_000_000;
const PIECE_BYTES = 4_000_000;

interface Followed<State> {
  readTo: number;
  state: State;
  busy?: Promise<void>;
}

/** `take` gets every line once, in order; most aren't for you, so look for your words before parsing it */
export function followTranscripts<State>(empty: () => State, take: (state: State, line: string) => void): (file: string) => Promise<State> {
  const followed = new Map<string, Followed<State>>();

  const readOn = async (file: string, follow: Followed<State>): Promise<void> => {
    const handle = await fs.promises.open(file);
    try {
      const { size } = await handle.stat();
      if (size < follow.readTo) Object.assign(follow, { readTo: 0, state: empty() }); // another file now
      let from = follow.readTo || Math.max(0, size - FIRST_LOOK_BYTES);
      let rest = Buffer.alloc(0);
      while (from < size) {
        const piece = Buffer.alloc(Math.min(PIECE_BYTES, size - from));
        const { bytesRead } = await handle.read(piece, 0, piece.length, from);
        if (!bytesRead) break;
        from += bytesRead;
        const bytes = Buffer.concat([rest, piece.subarray(0, bytesRead)]);
        const end = bytes.lastIndexOf(10) + 1; // whole lines only: Claude may be writing the last one
        for (const line of bytes.toString('utf8', 0, end).split('\n')) take(follow.state, line);
        rest = bytes.subarray(end);
        follow.readTo = from - rest.length;
      }
    } finally {
      await handle.close();
    }
  };

  return async (file) => {
    const follow = followed.get(file) ?? { readTo: 0, state: empty() };
    followed.set(file, follow);
    follow.busy ??= readOn(file, follow)
      .catch(() => undefined) // gone, or locked for a moment: what we knew
      .finally(() => (follow.busy = undefined));
    await follow.busy;
    return follow.state;
  };
}
