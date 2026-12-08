// "@send-email-to-sam" — the token the "@" menu inserts for a task; the server resolves it back (lazerApi.ts).
// First 5 words, accents dropped, only [a-z0-9-] so it survives the @mention regex.
export function mentionSlug(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .split('-')
    .slice(0, 5)
    .join('-');
}
