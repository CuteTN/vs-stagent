// 📖 The guide page (D-164, D-168): everyone and everything, read at your own pace. One section per agent / place.
// Static content only. "▶ Show me" replays the matching tour step (in demo mode).
import { Fragment, useEffect } from 'react';
import { go, href } from './router.ts';
import { NavLink } from './NavLink.tsx';
import { glideTo, outlineDark } from './bits.tsx';
import { GUIDE } from './guide-data.ts';
export { GUIDE, type GuideSection } from './guide-data.ts';

// The why behind every section below: shown first, kept out of GUIDE so it stays off the ❔ menu.
const PHILOSOPHY = [
  'VS-Stagent puts all your Claude Code sessions and to-dos in one list, and picks what’s next. It’s for people who find it hard to concentrate and hard to stick with things. That isn’t a flaw in you, and it costs more than missed deadlines: it wears on your mind and your body too.',
  '**Your head isn’t the storage.** Every Claude Code session and every to-do sits in one list, with recaps and 📍 checkpoint notes (a few lines on where you stopped), so coming back never starts with “where was I?”. 🛸 Moma, the app’s AI planner, picks what’s next and guesses how long it takes, so you don’t have to.',
  '**One thing at a time.** One [Now] card at the top of the list. It’s loud only when something really waits on you; everything else stays quiet. Stuck? The [🧶 Untangle] button finds one tiny first step.',
  '**See what interrupts you.** 👻 Ghosts capture interruptions. Some days you get haunted: a ping, a "quick" question, a rabbit hole, and the hour is gone without a trace. You can’t fix what you can’t see, so one click writes each ghost down, and later you see what haunts your days.',
  '**Flow, not force.** No rigid timers. Breaks you earn, nudges to drink water, stretch and go to bed, days off that are really off. Need quiet? 🤐 Mute any of Moma’s four AI minds (the crew, below).',
  '**Kind, not mean.** Nothing dies, breaks or punishes you. The crew (Moma’s four AI minds) roasts your tasks, never you, and every win counts. Over time the app shows you, kindly, where your time really goes and what you keep putting off.',
  '**Learn from what you finished.** Trying harder doesn’t last; a better way of working does. 🪬 Retrox, the app’s retro coach (an AI), looks back at a finished task with you, real blockers and all. From that he writes ♾️ Redox: your own way of doing that kind of task, which your next Claude sessions follow, with the dull steps handed to helper agents. Next time is easier, and not because you pushed harder.',
  '**You decide.** It suggests and drafts; it never acts for you without asking.',
];

// Every name the rest of the page uses, once, before it's used
const WHO = [
  '**Tabs** (hotkeys 1–6): the [📋 Queue] tab · [⚖️ Quorum] tab · [📅 Calendar] tab · [👽 Lazer] tab · [🪬 Retrox] tab · [📊 Stats] tab.',
  '**The header** has the [🐠] button (the Pond), the [🏅] button (your badges), the [⚙] button (Settings) and the [❔] button (Help), plus small ones, each explained below: the [🛸 Moma] switch (on / off) · [🕶️] button (lens: show only some of your items) · [💟] button (break) · [👻] button (ghost) · [📬] button (brain dump) · [🔔 Allow alarm] button (until you click it) · [📱] button (your phone) · [🔋] button (energy) · [🎮 Game] button (a game, while you have a 🪙 coin).',
  '**Session** = a Claude Code chat in VSCode. **📝 Task** = your own to-do.',
  '📋 **Queue**: the one list of every session and task, sorted for you. You’ll spend most of your time here.',
  '🛸 **Moma**: the AI planner. Scores everything and picks what’s next.',
  '🔥 🌊 ☯️ 🎨 **The crew**: Moma’s four minds (urgency, flow, value, interest). They vote on the order and argue about it, in character.',
  '⚖️ **Quorum**: the tab where the crew argues about the order, and where you watch your Claude sessions and their helper agents work.',
  '👽 **Lazer**: your own Claude chat inside the app. It can work the list for you.',
  '🪬 **Retrox**: looks back at a finished task and adds what it learned to ♾️ **Redox**, your saved ways of working, which your next sessions follow.',
  '🏆 **Win**: a task you finish, a session you archive in VSCode, or a blind spot (a thing you keep getting stuck on) you’ve learned.',
  '💟 **Break minutes**: earned by working.',
  '🐠 **The Pond**: every win lives on there as an animal.',
  '🪙 **Coin**: a finished task or a learned blind spot earns one. It buys a short 🎮 game that decides which animal that win brings to the Pond.',
];

const TOC: [string, string][] = [['philosophy', '🪶 Philosophy'], ['who', '🗺️ Who’s who'],...GUIDE.map((g): [string, string] => [g.id, `${g.emoji} ${g.title}`]), ['setup', '🔧 Prerequisites'], ['author', '💜 Author']];

/** **bold** → <b> for the guide text, and the near-black emoji (🔌 🕶️ 🩺) get their outline (nothing else). */
function rich(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/).map((p, i) => (p.startsWith('**') ? <b key={i}>{outlineDark(p.slice(2, -2))}</b> : <Fragment key={i}>{outlineDark(p)}</Fragment>));
}

export function GuidePage({ focus, onTour, onSetup }: { focus?: string; onTour: (step: number) => void; onSetup: () => void }) {
  // /guide/<section> from anywhere (a 🧩 quiz's 📖 In the Guide, the ❔ menu): bring that card into view once the page is laid out
  useEffect(() => {
    if (!focus) return;
    const t = window.setTimeout(() => glideTo(document.getElementById(`guide-${focus}`)), 60);
    return () => window.clearTimeout(t);
  }, [focus]);
  return (
    <main className="guide guide-page">
      <div className="guide-body">
      <h1>📖 Guide</h1>
      <p className="muted">
        Everyone and everything in VS-Stagent. Short version: <button className="link" onClick={() => onTour(0)}>▶ the 2-minute tour</button>. Just installed?{' '}
        <button className="link" onClick={() => glideTo(document.getElementById('guide-setup'))}>
          🔧 Check the prerequisites
        </button>{' '}
        first.
      </p>
      <section id="guide-philosophy" className={`guide-sec ${focus === 'philosophy' ? 'focus' : ''}`}>
        <h2>🪶 Philosophy</h2>
        {PHILOSOPHY.map((p, i) => (
          <p key={i}>{rich(p)}</p>
        ))}
      </section>
      <section id="guide-who" className={`guide-sec ${focus === 'who' ? 'focus' : ''}`}>
        <h2>🗺️ Who’s who</h2>
        <ul className="guide-who">
          {WHO.map((p, i) => (
            <li key={i}>{rich(p)}</li>
          ))}
        </ul>
      </section>
      {GUIDE.map((g) => (
        <section key={g.id} id={`guide-${g.id}`} className={`guide-sec ${focus === g.id ? 'focus' : ''}`}>
          <h2>
            {outlineDark(g.emoji)} {outlineDark(g.title)}
            {g.step !== undefined && (
              <button className="btn small" onClick={() => onTour(g.step!)}>
                ▶ Show me
              </button>
            )}
          </h2>
          {g.body.map((p, i) => (
            <p key={i}>{rich(p)}</p>
          ))}
          {g.voice && (
            <p className="tour-line">
              <span className="tour-who">{g.voice.who}</span> <i>“{g.voice.line}”</i>
            </p>
          )}
          {g.id === 'quizzes' && (
            <NavLink className="btn" href={href('quizzes')}>
              🧩 Open the quiz bank
            </NavLink>
          )}
        </section>
      ))}
      <section id="guide-setup" className={`guide-sec ${focus === 'setup' ? 'focus' : ''}`}>
        <h2>🔧 Prerequisites</h2>
        <p>What VS-Stagent needs: Node, Git for Windows (the start scripts run in its Bash), the Claude Code extension in VSCode (logged in), and VS-Stagent’s hooks in your Claude settings (they tell it when a session needs you). Click the [Check prerequisites] button below to check all of it. If the hooks are missing, the [Install] button in that list adds them.</p>
        <button className="btn" onClick={onSetup}>
          Check prerequisites
        </button>
      </section>
      <section id="guide-author" className="guide-sec guide-author">
        <h2>💜 Author</h2>
        <p>CuteTN 2026 💜</p>
        <p className="muted small">
          Open source under the GNU AGPL v3.0:{' '}
          <a href="https://github.com/CuteTN/vs-stagent" target="_blank" rel="noopener noreferrer">
            get the source code
          </a>
          .
        </p>
      </section>
      </div>
      <nav className="guide-toc guide-side neu-scroll thin">
        {TOC.map(([id, label]) => (
          <NavLink key={id} href={href('guide', id)} onGo={() => (go('guide', id, { replace: true }), glideTo(document.getElementById(`guide-${id}`)))}>
            {outlineDark(label)}
          </NavLink>
        ))}
      </nav>
    </main>
  );
}
