// 🎃 Trick of the week (D-776, D-786, D-790): known ADHD tricks, one a week. Each is judged by ONE 📊 number: the week
// it ran vs the week before → "helped" / "no change". Fixed list on purpose: no AI call picks or judges them.

/** the 📊 numbers a trick can move; `up` = more is better */
export type TrickMetric = 'wins' | 'switches' | 'ghostMin' | 'startLagH' | 'breakMin' | 'lateNights';

export const TRICK_METRICS: Record<TrickMetric, { label: string; better: 'up' | 'down'; unit: string }> = {
  wins: { label: 'wins', better: 'up', unit: '' },
  switches: { label: 'switches a day', better: 'down', unit: '' },
  ghostMin: { label: '👻 ghost time a work day', better: 'down', unit: ' min' },
  startLagH: { label: 'wait before you start a task', better: 'down', unit: ' h' },
  breakMin: { label: 'break time taken', better: 'up', unit: ' min' },
  lateNights: { label: 'late nights', better: 'down', unit: '' },
};

export interface Trick {
  id: string; // stays forever: the 8-week rule and old weeks look it up
  name: string;
  how: string; // one line, what to actually do
  metric: TrickMetric;
}

/** order = the tie-break when the numbers say nothing yet (a fresh install picks from the top) */
export const TRICKS: Trick[] = [
  { id: 'done-list', name: 'Done list', how: 'Write down every small thing you finish, not only what is left.', metric: 'wins' },
  { id: 'frog', name: 'Eat the frog', how: 'Do the task you dread most first, before mail, chat or anything easy.', metric: 'startLagH' },
  { id: 'timebox', name: 'Timebox', how: 'Give a task a fixed slot (say 25 min). When it ends, stop or choose to go on.', metric: 'switches' },
  { id: 'one-thing', name: 'One thing at a time', how: 'Keep one task and one session in front of you; close the other windows.', metric: 'switches' },
  { id: 'two-minute', name: 'Two-minute rule', how: 'If it takes under 2 minutes, do it now instead of writing it down.', metric: 'wins' },
  { id: 'public', name: 'Work in public', how: 'Tell someone what you are doing next and when you will report back.', metric: 'ghostMin' },
  { id: 'tiny-step', name: 'Tiny first step', how: 'Shrink the next step until it is silly-small: open the file, write one line.', metric: 'startLagH' },
  { id: 'pomodoro', name: 'Breaks on a clock', how: '25 min on, 5 min off. Take the break even when you are in flow.', metric: 'breakMin' },
  { id: 'shutdown', name: 'Shutdown ritual', how: 'At the end of work, note where you stopped and what is first tomorrow, then close everything.', metric: 'lateNights' },
  { id: 'body-double', name: 'Body double', how: 'Work next to someone (a call, a café, a video) while each of you does your own thing.', metric: 'ghostMin' },
  { id: 'visible-timer', name: 'Visible timer', how: 'Keep a timer where you can see it, so time stays something you can see.', metric: 'ghostMin' },
  { id: 'phone-away', name: 'Phone in another room', how: 'Put the phone out of reach while you work; check it on breaks.', metric: 'switches' },
  { id: 'reward', name: 'Reward after', how: 'Pick a small treat and have it only once the task is done.', metric: 'wins' },
  { id: 'next-day-plan', name: 'Tomorrow’s first task', how: 'Before you stop, pick tomorrow’s first task and leave it open on screen.', metric: 'startLagH' },
];

export const trickById = (id: string | undefined) => TRICKS.find((t) => t.id === id);

/** D-790: the only repeat rule. Moma never picks a trick used (or skipped) in the last 8 weeks; your [Keep] is yours */
export const NO_REPEAT_WEEKS = 8;
