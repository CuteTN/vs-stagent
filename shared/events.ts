// 📣 What happened in the app, as plain facts (D-822). Business code (server or page) only ever says "this happened";
// whoever cares listens. The 🏅 badges are the first listener, but no event is named after a badge, and nothing here
// knows badges exist. Page facts travel to the server through POST /api/event (only the `PageEvent` types are accepted).

/** facts the server's own code reports */
export type ServerEvent =
  | { type: 'app:open' } // the page connected (a tab opened or reloaded)
  | { type: 'win'; id: string; kind: 'task' | 'session' | 'learn'; at: number; animal: string /* '' = a 🪙 coin, the animal comes later (game:won) */; createdAt?: number; ugh?: boolean }
  | { type: 'win:undone'; id: string }
  | { type: 'task:start'; id: string; at: number }
  | { type: 'task:pause'; id: string; at: number }
  | { type: 'task:restore'; ids: string[] } // [Undo] after a delete
  | { type: 'task:steps-added'; id: string; n: number; by: 'you' | 'lazer' }
  | { type: 'session:prompt'; id: string; at: number } // you sent a message to a Claude session
  | { type: 'session:revived'; id: string } // a session you'd archived got a new message from you, so it came back
  | { type: 'sessions:open'; count: number } // open (not archived) sessions right now, sent when it changes
  | { type: 'priority:set'; id: string; value: number; highest: boolean; lowest: boolean } // highest / lowest = above / below every other queue item
  | { type: 'break:end'; min: number; at: number; early: boolean } // early = 🚑 ended before its time
  | { type: 'bank:full'; min: number } // 💟 the break bank reached its max
  | { type: 'care:done'; kind: 'water' | 'stretch'; at: number }
  | { type: 'bedtime:snooze'; night: string } // 💤 [🔜 15 more min]
  | { type: 'nap:end'; day: string; from: string; to: string; through: boolean } // 🎐 a nap ended; through = no work in its last 3/4
  | { type: 'ghost:start'; at: number }
  | { type: 'ghost:end'; start: number; end: number }
  | { type: 'dump:add'; at: number }
  | { type: 'trick:verdict'; week: string; id: string; verdict: 'helped' | 'no change' }
  | { type: 'trick:skip'; week: string }
  | { type: 'crew:used'; how: 'top-pick' | 'steer' | 'energy' | 'fight'; at: number }
  | { type: 'crew:mute'; muted: string[] } // the minds muted after the change
  | { type: 'moma:auto-off'; overBudget: boolean } // you switched ⚙ Auto Moma off (switch or warning card)
  | { type: 'moma:slept' } // she switched herself off: 2 h of nothing on the page
  | { type: 'usage:limit-hit'; which: '5-hour' | 'weekly' } // a plan limit reached 100 %
  | { type: 'session:capped'; id: string; which?: '5-hour' | 'weekly' } // ⛽ a session stopped on the usage limit (StopFailure)
  | { type: 'session:continued'; id: string; late: boolean } // ⛽ Auto continue sent `continue` (late = the reset was missed while off)
  | { type: 'session:continue-missed'; id: string } // ⛽ Auto continue couldn't send (its tab is closed)
  | { type: 'lazer:message'; at: number } // you sent 👽 Lazer a message
  | { type: 'worklog:add'; id: string; auto: boolean; at: number } // a 🪵 line was logged into an item
  | { type: 'leftoff:written'; id: string } // 📍 a "where you stopped" note saved
  | { type: 'loose:dealt'; id: string } // 🫧 a loose-end card answered (any button)
  | { type: 'blocker:cleared'; id: string; step: string }
  | { type: 'redox:used'; profile: string } // a session loaded a ♾️ profile
  | { type: 'redox:created'; profile: string } // a ♾️ Write made a new profile
  | { type: 'retro:written'; id: string } // a ♾️ Write of a retro
  | { type: 'skill:built'; name: string } // a skill was built for a workflow (🎬 Make it a skill)
  | { type: 'tags:set'; id: string; tags: string[] } // an item's own tags after a change
  | { type: 'lenses:changed'; count: number }
  | { type: 'calendar:add'; id: string } // an item was put on the 📅 Calendar
  | { type: 'reminder:done'; id: string } // one of your own 🎗️ reminders marked done
  | { type: 'dayoff:set'; day: string; on: boolean; at: number; daysOff: string[] } // daysOff = the whole list after the change
  | { type: 'settings:theme'; theme: string }
  | { type: 'settings:spice'; level: number }
  | { type: 'aboutme:saved'; text: string } // read, never stored by a listener
  | { type: 'game:won'; game: string; animal: string; at: number; pick: number; flags: string[] } // 🎮 a game reached its prize: a coin spent (D-891); pick = its position in the game, flags = 🤫 bonus badges earned on the way
  | { type: 'tick'; at: number; doing: boolean } // once a minute; doing = a task is in ⏳ doing
  | PageEvent;

/** facts only the page sees; it reports them with `emit()` from web/events.ts */
export type PageEvent =
  | { type: 'quiz:answered'; id: string; right: boolean }
  | { type: 'quiz:learn'; id: string } // 👽 Learn more about a quiz
  | { type: 'lazer:template' } // a 📋 template picked into 👽 Lazer's box
  | { type: 'quizbank:filter'; show: string }
  | { type: 'history:open'; id: string }
  | { type: 'key:action'; key: string } // something done with a shortcut key
  | { type: 'stats:open' }
  | { type: 'calendar:month'; offset: number } // months away from now
  | { type: 'interesting:asked'; id: string } // 💘 Make it interesting clicked on an item
  | { type: 'untangle:asked'; id: string } // 🧶 Untangle clicked on an item
  | { type: 'tour:finished'; full: boolean }
  | { type: 'prereq:all' } // every 🔧 Prerequisites tick is green
  | { type: 'danger:confirm-shown' }
  | { type: 'pond:click'; animal: string } // one Pond creature clicked (its own key, not its kind)
  | { type: 'pond:scare'; animal: string } // the emoji of a creature that got scared
  | { type: 'pond:dragon-seen' }
  | { type: 'pond:export' }
  | { type: 'game:slingback' } // 🧊 a stone slung backwards, away from the mountain
  | { type: 'game:bigpop' } // 🫧 one shot got rid of 20+ bubbles (popped + dropped)
  | { type: 'game:hungry' } // 🐺 your wolf ate 5 sheep within 10 s
  | { type: 'game:doubledip' } // 🎱 2+ animal balls potted by one shot
  | { type: 'game:inspector' } // 🥤 every animal found at least once in one game
  | { type: 'game:linecut' } // 🐾 a 4-in-a-line special went off (D-1042)
  | { type: 'game:wipeout' } // 🐾 a 5-in-a-line special went off (only this one, never the 4-line badge too)
  | { type: 'game:kaboom' } // 🐾 a cross / L 💣 went off
  | { type: 'game:inkbath' } // 🐙 inked 5 times in one game (D-1053)
  | { type: 'game:mapped' } // 🌽 no dark corner left in one Corn Maze (D-1151)
  | { type: 'keep:bounce' } // a thrown 🗿 hit the Pond's edge
  | { type: 'keep:quake' } // a thrown 🗿 shook the ground
  | { type: 'keep:afloat'; n: number; ms: number }; // n stones off the seabed together for ms

export type AppEvent = ServerEvent;
export type EventType = AppEvent['type'];

/** the page may only send these: anything else is dropped by the server */
export const PAGE_EVENTS: ReadonlySet<string> = new Set<PageEvent['type']>([
  'quiz:answered', 'quiz:learn', 'lazer:template', 'quizbank:filter', 'history:open', 'key:action', 'stats:open', 'calendar:month', 'interesting:asked',
  'untangle:asked', 'tour:finished', 'prereq:all', 'danger:confirm-shown', 'pond:click', 'pond:scare', 'pond:dragon-seen', 'pond:export',
  'keep:bounce', 'keep:quake', 'keep:afloat', 'game:slingback', 'game:bigpop', 'game:hungry', 'game:doubledip', 'game:inspector',
  'game:linecut', 'game:wipeout', 'game:kaboom', 'game:inkbath', 'game:mapped',
]);
