import { useEffect, useState, type ComponentType } from 'react';
import { getJson } from './bits.tsx';
import { go } from './router.ts';
import { BrickBreaker } from './games/Brick.tsx';
import { BubbleShooter } from './games/Bubble.tsx';
import { MemoryPairs } from './games/Memory.tsx';
import { RainCatcher } from './games/Rain.tsx';
import { IceSlinger } from './games/Ice.tsx';
import { HuntingWolves } from './games/Wolves.tsx';
import { BilliardPool } from './games/Pool.tsx';
import { CupTrackers } from './games/Cups.tsx';
import { PawSwap } from './games/Paw.tsx';
import { AwakenKraken } from './games/Kraken.tsx';
import { CornMaze } from './games/Maze.tsx';
import { ClawDash } from './games/Claw.tsx';
import { nameOf, type GameProps } from './games/kit.ts';

// 🎮 Games (wiki/games.md, Phase 26). A 🪙 coin buys one game; the animal you reach is the animal of the task that earned
// the coin (D-940). Nothing about a game in progress is stored: quitting, leaving the page or F5 just forgets it, and the
// coin was never spent (D-883). The server rolls the prizes and spends the coin only when you reach one.

interface GameInfo {
  coins: number;
  free: boolean;
  aura: boolean;
}

/** every game: its card says one hook line, never the rules (D-949); `tip` is the one-line reminder while playing.
 *  `hard` = in the Challenger's Zone, under the others. */
const GAMES: { id: string; emoji: string; name: string; hook: string; tip: string; hard?: true; Play: ComponentType<GameProps> }[] = [
  { id: 'brick', emoji: '🧱', name: 'Brick Breaker', hook: 'Smash your way to the animal you want.', tip: 'The first animal the ball touches is yours.', Play: BrickBreaker },
  { id: 'memory', emoji: '🧠', name: 'Memory Pairs', hook: 'Save the best for last.', tip: 'Match pairs. The last animal left is yours.', Play: MemoryPairs },
  { id: 'rain', emoji: '🌧️', name: 'Rain Catcher', hook: 'It’s raining eggs. Catch the right ones.', tip: 'The first animal to 50 caught eggs is yours.', Play: RainCatcher },
  { id: 'bubble', emoji: '🫧', name: 'Bubble Shooter', hook: 'Pop your favourite out of the crowd.', tip: 'Pop 3 of a colour. The first animal set free is yours.', Play: BubbleShooter },
  { id: 'ice', emoji: '🧊', name: 'Ice Slinger', hook: 'Someone’s frozen up the mountain. Sling them free.', tip: 'Pull back and let go. Break through to the animal you want.', Play: IceSlinger },
  { id: 'wolves', emoji: '🐺', name: 'Hunting Wolves', hook: 'Two wolves, one flock. Leave your favourite for last.', tip: 'Steer with the mouse or the arrow keys. The last sheep left is yours.', Play: HuntingWolves },
  { id: 'pool', emoji: '🎱', name: 'Billiard Pool', hook: 'Pot them all. Save the best for the last shot.', tip: 'Pull back from the white ball and let go. The last ball potted is yours.', Play: BilliardPool },
  { id: 'cups', emoji: '🥤', name: 'Cups Tracker', hook: 'Keep your eye on the cup.', tip: 'Follow the cups, then pick one. The first animal found 3 times is yours.', Play: CupTrackers },
  { id: 'paw', emoji: '🐾', name: 'Paw Swap', hook: 'Line them up. Your favourite fills up first.', tip: 'Swap 2 neighbours to line up 3 or more. The first animal to 30 popped tiles is yours.', Play: PawSwap },
  { id: 'kraken', emoji: '🐙', name: 'Awaken Kraken', hook: 'Don’t wake the Kraken. Just get them out.', tip: 'Mouse or ← → / A D to move, click or Space to shoot. Don’t shoot the Kraken! The first bubble to burst is yours.', Play: AwakenKraken },
  { id: 'maze', emoji: '🌽', name: 'Corn Maze', hook: 'Lost in the corn. Your favourite waits outside.', tip: 'Arrow keys / WASD, or click where to go. The animal you step out to is yours.', Play: CornMaze },
  { id: 'claw', emoji: '✴️', name: 'Claw Dash', hard: true, hook: 'Five floors, one hall each. Fight for yours.', tip: 'Click, Space or ↑ to jump (hold to keep jumping). The floor you’re on at the halls is yours.', Play: ClawDash },
];

/** 🎲 the first card: one of the games above, picked for you (no Play of its own) */
const RANDOM = { id: 'random', emoji: '🎲', name: 'Random Game', hook: 'Can’t choose? Let the dice pick.' };

/** 🪙 no coin: a nudge back to work, with a wink */
const NO_COIN = [
  '🪙 No coin, no game. Go finish a 📝 task: the animals will wait. They’re very patient. Mostly.',
  '🪙 The arcade takes coins, not good intentions. Finish a 📝 task and come back.',
  '🪙 Your pockets are empty. A finished 📝 task fixes that.',
  '🪙 Nice try. Games cost one coin, and coins come from finished 📝 tasks.',
];

type Play = { game: string; id: string; prizes: string[] } | { won: string; title: string; game: string; test?: boolean };

/** a POST that hands back the server's reply (bits.post only says ok / not ok) */
async function send<T>(url: string, body: unknown): Promise<T | undefined> {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return r.ok ? ((await r.json()) as T) : undefined;
}

export function GamePage({ coins }: { coins: number }) {
  const [info, setInfo] = useState<GameInfo>();
  const [play, setPlay] = useState<Play>();
  const [err, setErr] = useState('');
  useEffect(() => void getJson('/api/game').then(setInfo), [coins, play && 'won' in play]);

  const start = async (game: string) => {
    setErr('');
    const g = await send<{ id: string; prizes: string[] }>('/api/game/start', { game });
    if (g) setPlay({ game, ...g });
    else setErr('No coin to spend right now.');
  };
  const reached = async (game: string, id: string, pick: number, flags: string[] = []) => {
    const r = await send<{ animal: string; title: string; test?: boolean }>('/api/game/claim', { id, pick, flags });
    if (r) setPlay({ won: r.animal, title: r.title, game, test: r.test });
    else (setPlay(undefined), setErr('That game was already over. Your coin is still yours.'));
  };

  if (play && 'id' in play) {
    const g = GAMES.find((x) => x.id === play.game)!;
    return (
      <main className="game-page">
        <div className="game-bar">
          <b>
            <span className="dark-emoji">{g.emoji}</span> {g.name}
          </b>
          <span className="muted small">{g.tip}</span>
          <button className="btn" title="Your coin comes back: nothing is spent until you reach an animal" onClick={() => setPlay(undefined)}>
            ✕ Quit, keep the coin
          </button>
        </div>
        <g.Play key={play.id} prizes={play.prizes} onPrize={(i, flags) => reached(play.game, play.id, i, flags)} />
      </main>
    );
  }

  if (play)
    return (
      <main className="game-page">
        <div className="game-won">
          <div className="game-won-animal dark-emoji">{play.won}</div>
          {play.test ? (
            <>
              <b>
                {play.won} {nameOf(play.won)} would be yours
              </b>
              <span className="muted">🚩 A test coin: nothing was saved, no animal and no badge.</span>
            </>
          ) : (
            <>
              <b>
                {play.won} {nameOf(play.won)} moved into your 🐠 Pond
              </b>
              <span className="muted">for “{play.title}”</span>
            </>
          )}
          <div className="game-won-btns">
            {!play.test && (
              <button className="btn" onClick={() => go('pond')}>
                🐠 See it in the Pond
              </button>
            )}
            {!!info?.coins && (
              <button className="btn" onClick={() => (setPlay(undefined), start(play.game))}>
                <span className="dark-emoji">🎮</span> Play again
              </button>
            )}
            <button className="btn" onClick={() => setPlay(undefined)}>
              Done
            </button>
          </div>
        </div>
      </main>
    );

  const n = info?.coins ?? coins;
  const broke = NO_COIN[new Date().getMinutes() % NO_COIN.length]; // a different one now and then, never flickering while you hover
  const card = (g: Omit<(typeof GAMES)[number], 'tip' | 'Play'>) => (
    <div key={g.id} className="badge-card game-card">
      <span className="game-card-icon dark-emoji">{g.emoji}</span>
      <b>{g.name}</b>
      <span className="small muted">{g.hook}</span>
      {/* the tip sits on a wrapper: a disabled button may not get the hover */}
      <span className="game-play" title={n ? undefined : broke}>
        <button className="btn" disabled={!n} onClick={() => start(g === RANDOM ? GAMES[Math.floor(Math.random() * GAMES.length)].id : g.id)}>
          Play
        </button>
      </span>
    </div>
  );
  return (
    <main className="game-page">
      <div className="badges-head">
        <b>
          <span className="dark-emoji">🎮</span> Games
        </b>
        <span className="muted small">
          {info?.free ? '🚩 Test coins: they never run out, and what you win is marked as a test.' : `🪙 ${n} coin${n === 1 ? '' : 's'}.`} A game spends one coin and wins you one animal for your 🐠 Pond. Leave before the end and the coin comes back.
        </span>
      </div>
      {info?.aura && <p className="game-aura">✨ This game’s animal comes with an aura.</p>}
      {err && <p className="muted">{err}</p>}
      <div className="badge-grid" data-tour="games">
        {[RANDOM, ...GAMES.filter((g) => !g.hard)].map(card)}
      </div>
      <section className="game-zone">
        <h2>
          <span className="dark-emoji">🔥</span> Challenger’s Zone
        </h2>
        <span className="muted small">Hard on purpose. Same coin, same kind of animal, more sweat.</span>
        <div className="badge-grid">{GAMES.filter((g) => g.hard).map(card)}</div>
      </section>
    </main>
  );
}
