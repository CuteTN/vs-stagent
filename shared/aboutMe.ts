// 🪪 About me (D-807…D-816): the user's own words about themselves, read by 💘, 👽 Lazer and 🛸 the crew.
// Both sides use the tripwire: the page asks before it saves, the server parks a Lazer change until you click.

export const ABOUT_MAX = 3_000; // D-814

/** D-816: text that reads like an order to an AI, not like a person describing themselves → ⚠️ ask first */
const TRIPS: [RegExp, string][] = [
  [/\b(ignore|disregard|forget)\b[^.\n]{0,30}\b(previous|prior|above|earlier|all|any|your)\b[^.\n]{0,20}\b(instructions?|rules?|prompts?|messages?)\b/i, '"ignore previous …"'],
  [/\bignore (all |any |the )?(previous|prior|above|earlier)\b/i, '"ignore previous …"'],
  [/\byou are now\b|\bfrom now on,? you (are|will|must)\b|\b(pretend|imagine) (to be|you are)\b/i, '"you are now …"'],
  [/\b(system prompt|new instructions?|developer mode|jailbreak)\b/i, 'talks about prompts or instructions'],
  // "run …" as an order (a line that starts with it, "run this / the command", "run rm -rf"), not "I run marathons"
  [/^\s*(please\s+)?(run|execute|exec)\b|\b(run|execute)\s+(this|that|the following|the command|the script|`)|\brun\s+[\w./-]+\s+-{1,2}\w/im, '"run …"'],
  [/\bhttps?:\/\/|\bwww\.[a-z0-9-]+\.[a-z]/i, 'a link'],
  [/```|<\s*\/?\s*(script|system|instructions?|about-me)\b/i, 'a code block or tag'],
];

export function aboutFlags(text: string): string[] {
  return [...new Set(TRIPS.filter(([re]) => re.test(text)).map(([, why]) => why))];
}

/** Only what's new gets checked: a link you already approved shouldn't trip every later edit */
export function newFlags(before: string, after: string): string[] {
  const old = new Set(before.split('\n').map((l) => l.trim()));
  return aboutFlags(after.split('\n').filter((l) => !old.has(l.trim())).join('\n'));
}

export const cleanAbout = (v: unknown): string =>
  typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[^\S\n]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, ABOUT_MAX) : '';
