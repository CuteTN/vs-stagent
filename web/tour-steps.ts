// 👋 The tour (D-164…D-167): 19 steps, ~2 min, in tab order (all Queue steps first, then the other tabs). Each step: a
// narrator line in plain words (one or two ideas, every name introduced before it's used), then that agent's own line
// (max spice, D-169). Targets are CSS selectors, mostly `data-tour="…"` attributes on the normal UI. guide-data.ts `step:`
// points at these indexes: reorder here = renumber there.
// Adding a core feature later = one data-tour attribute + one step here + one guide section.

export type TourTab = 'queue' | 'quorum' | 'calendar' | 'lazer' | 'retrox' | 'pond' | 'game' | 'stats' | 'settings';

export interface TourStep {
  tab: TourTab;
  targets: string[]; // each selector = one spotlight; none found → the bubble sits in the middle
  title: string;
  say: string; // narrator
  who: string; // the agent's emoji
  line: string; // the agent, in its own voice
}

export const TOUR: TourStep[] = [
  {
    tab: 'queue',
    targets: ['[data-tour="queue"]'],
    title: '📋 The Queue',
    say: 'The [📋 Queue] tab is your one list of everything to do: every Claude session from every VSCode window, plus your own 📝 tasks. 🛸 Moma, the app’s AI planner, puts whatever needs you on top. Her four minds will comment along the way: 🔥 Blaze (urgency), 🌊 Drift (flow), ☯️ Sage (value) and 🎨 Muse (interest).',
    who: '🛸',
    line: "Twelve tabs, three windows, one brain. I sort the chaos so you don't have to. You're welcome.",
  },
  {
    tab: 'queue',
    targets: ['[data-tour="now"]'],
    title: '🐸 Something needs you',
    say: 'The top card is the one thing that needs you right now. In this demo it’s 🐸 Frog, a Claude session (each one gets an animal name). It has waited 6 minutes for your OK to run a command. The [⏎ Jump] button (or hotkey Enter) brings that exact VSCode window and tab to the front.',
    who: '🔥',
    line: 'SIX MINUTES for one click. Bomb squads cut wires faster.',
  },
  {
    tab: 'queue',
    // three spotlights (D-317), told left to right as they sit on the card: her estimate, her score, YOUR priority box
    targets: ['[data-tour="now"] .effort', '[data-tour="now"] .score', '[data-tour="now"] .prio'],
    title: '🛸 What sets the order',
    say: 'These three boxes on each card decide where it sits in the list. From left to right: Moma’s time guess, her score (higher goes first), and your priority. Click your priority box to change it: 100 is normal, 150 = sooner, 50 = later.',
    who: '🛸',
    line: 'I estimate so you never have to. Your last estimate was "five minutes". It was Tuesday.',
  },
  {
    tab: 'queue',
    targets: ['[data-tour="steer"]', '[data-tour="energy"]'],
    title: '🎯 Steer Moma + 🔋 Energy',
    say: 'Two ways to nudge Moma’s order. The [🎯] box above the list: tell her what to favour, in plain words ("backend first until 15:00"). The [🔋] button in the header: your energy; low brings quick, easy items up, high brings the hard ones.',
    who: '🛸',
    line: "Leave me a note and I lean. Leave me a flat battery and I go easy. Leave me nothing and I guess. Loudly.",
  },
  {
    tab: 'queue',
    targets: ['#s-demo-passport'],
    title: '📝 Tasks',
    say: 'Your own to-dos sit in the same list, each showing just its next step. A Claude session can belong to a task: here, 🦉 Owl is a session working on this one. Dreading a task? Its [😖 Ugh] button makes Moma tuck it between two things you like.',
    who: '🎨',
    line: 'Paperwork. Beige on beige. But a deadline in two days? Finally, some tension.',
  },
  {
    tab: 'queue',
    targets: ['[data-tour="untangle"]'],
    title: '🧶 Untangle',
    say: 'The [🧶 Untangle] button helps you start something that feels new, unclear or scary. It opens a chat with 👽 Lazer, the app’s own Claude: he asks you a few small questions, then gives you one tiny first step.',
    who: '👽',
    line: "Tell me where it hurts. Small questions only. I'm an alien, not a dentist.",
  },
  {
    tab: 'queue',
    targets: ['[data-tour="wins"]', '[data-tour="bank"]'],
    title: '🏆 Wins and 💟 breaks',
    say: 'Finishing things earns you breaks. Each finished item (a Claude session that ended, or a task you marked done) goes on the [🏆] list at the top of the [📋 Queue] tab and earns 💟 break minutes. Click the [💟] button in the header to spend those minutes on a break whenever you like.',
    who: '🌊',
    line: "Two wins before lunch. That's not a workday, that's a speedrun with snacks.",
  },
  {
    tab: 'queue',
    targets: ['[data-tour="ghost"]', '[data-tour="dump"]'],
    title: '👻 Ghosts + 📬 brain dump',
    // the story is the point, not a joke (D-647): unnoticed things eat time without a trace
    say: 'See what keeps stealing your time: log each interruption as a 👻 ghost. When something pulls you away, press the [👻] button (or hotkey I) and type who or what it was; press it again when it’s over. The [📬] button next to it (or hotkey B) is your brain dump: park a random thought there and read it later.',
    who: '☯️',
    line: 'You can’t exorcise a ghost you never wrote down. Name it, and it starts paying rent.',
  },
  {
    tab: 'queue',
    targets: ['[data-tour="lens"]', '[data-tour="now"] .tag-row'],
    title: '🏷️ Tags + 🕶️ lenses',
    say: '🏷️ Tags are labels on each item (work, study). A 🕶️ lens is a saved filter that shows only items with the tags you pick: an "Office" lens, for example, hides side projects. Pick a lens with the [🕶️] button in the header (or hotkey F).',
    who: '🛸',
    line: "Office lens on, side projects gone. What I can't see, I can't roast. Tragic.",
  },
  {
    tab: 'queue',
    targets: ['[data-tour="phone"]'],
    title: '📱 Your phone',
    say: 'Optional: your phone can buzz when a Claude session finishes or needs you while you’re away from your PC, and you can answer it from there. The [📱] button in the header connects it. Setup takes about 10 minutes, once, so leave it for later.',
    who: '🔥',
    line: 'You left for coffee. Frog asked one question. I now have your NUMBER.',
  },
  {
    tab: 'quorum',
    targets: ['[data-tour="quorum"]'],
    title: '⚖️ The Quorum',
    say: 'The [⚖️ Quorum] tab shows why your list is in its order: Moma’s four minds argue it out like a group chat. Disagree with the order? Press the [🎤] button (or hotkey N) and type why; they score your list again.',
    who: '☯️',
    line: "Passport, open 23 days. I'm not angry. I'm just keeping receipts.",
  },
  {
    tab: 'quorum',
    targets: ['.session-node.working', '.agent-node'],
    title: '🤖 Agents at work',
    say: 'The [⚖️ Quorum] tab is also your live view of every Claude session at work. A session can start its own helper agents (not Moma’s minds): here 🦊 Fox has three, and you can watch each one live. Double-click a session’s card to jump to it in VSCode.',
    who: '🌊',
    line: "Fox split into three agents. That's not multitasking, that's a co-op speedrun.",
  },
  {
    tab: 'calendar',
    targets: ['[data-tour="calendar"]'],
    title: '📅 Calendar + ⛱️ days off',
    say: 'The [📅 Calendar] tab is your month at a glance: deadlines, things you’re waiting on, and wins. Click a day to mark it as a day off; Moma plans around it.',
    who: '🌊',
    line: 'A day off is not a bug in the schedule. It’s the feature that keeps the rest of it running.',
  },
  {
    tab: 'lazer',
    targets: ['[data-tour="lazer"]'],
    title: '👽 Lazer',
    say: 'Lazer is your own Claude chat, inside the app, on the [👽 Lazer] tab. Ask side questions, or tell him "add a task…" or "mark it done", and he does it for you.',
    who: '👽',
    line: 'I crossed the galaxy to manage your to-do list. My species will never let me live this down.',
  },
  {
    tab: 'pond',
    targets: ['[data-tour="pond"]', '[data-tour="pond-btn"]'],
    title: '🐠 The Pond',
    say: 'The [🐠 Pond] page shows your finished work as animals: a finished session brings its own animal, a finished task gets its animal from a short game (next step). Every 10 finished items, a 🗿 keepsake (a small stone) joins them. The [🐠] button in the header brings you here.',
    who: '🎨',
    line: 'Every creature in here is a thing you finished. And keep showing up… something in there is waiting. 🥚',
  },
  {
    tab: 'game',
    targets: ['[data-tour="games"]', '[data-tour="game-btn"]'],
    title: '🎮 Games',
    say: 'The [🎮 Games] page is where you win an animal for a finished task. Each finished task earns one 🪙 coin, and one coin buys one short game: play your way to the animal you like. You can’t lose. The [🎮 Game] button is in the header only while you have a coin.',
    who: '🌊',
    line: 'Twelve games, one coin each. Pick your favourite animal and go get it. Honestly, that is how I pick my colleagues too.',
  },
  {
    tab: 'retrox',
    targets: ['[data-tour="retrox"]'],
    title: '🪬 Retrox',
    // the reward: only that it earns an aura, never what an aura does (D-607)
    say: 'The [🪬 Retrox] tab makes your next similar task easier. Pick a finished item and answer a few questions about what got in your way (a retro). You get a ♾️ Redox: a step-by-step recipe for that kind of task. Next time, a Claude session in VSCode offers the recipe and follows it if you say yes.',
    who: '🪬',
    line: 'One finished thing. I want what got in your way, not how you felt about it. Feelings go to Lazer. Finish a retro, and that item’s animals in the Pond get an ✨ aura.',
  },
  {
    tab: 'stats',
    targets: ['[data-tour="stats"]'],
    title: '📊 Stats',
    say: 'The [📊 Stats] tab shows your best hours, where the time went, what you keep putting off, and what keeps pulling you away (your 👻 ghosts). Nothing is graded.',
    who: '☯️',
    line: 'Receipts. Every minute, every "five minutes" that took an hour. I keep them so you don\'t have to.',
  },
  {
    tab: 'settings',
    targets: ['[data-tour="settings"]', '[data-tour="help"]'],
    title: '⚙ Settings and ❔ Help',
    say: 'The [⚙] button opens your settings: start with your hours (the [🕗 Work days + hours] section) and how sharp Moma’s jokes about your tasks are (the [🌶️ Spice] section). Lost later? The [❔] button (or hotkey ?) opens a menu: replay this tour, or read the [📖 Guide] page, the full manual.',
    who: '🛸',
    line: "That's the tour. The fish are real, the deadlines are realer. Go.",
  },
];
