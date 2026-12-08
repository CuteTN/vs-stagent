// A plain line diff for ♾️ Redox's "see every change before Write" (D-559). Files are small markdown, so a
// textbook LCS is enough; past the cap it gives up on alignment and shows old out, new in.

export type DiffLine = { t: ' ' | '+' | '-' | '…'; s: string };
const CAP = 2_000_000; // cells in the LCS table

export function lineDiff(oldText: string, newText: string): DiffLine[] {
  const a = oldText.split('\n');
  const b = newText.split('\n');
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const A = a.slice(pre, a.length - suf);
  const B = b.slice(pre, b.length - suf);
  const mid: DiffLine[] = [];
  if (A.length * B.length > CAP) {
    for (const s of A) mid.push({ t: '-', s });
    for (const s of B) mid.push({ t: '+', s });
  } else {
    const n = A.length;
    const m = B.length;
    const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (A[i] === B[j]) (mid.push({ t: ' ', s: A[i] }), i++, j++);
      else if (L[i + 1][j] >= L[i][j + 1]) mid.push({ t: '-', s: A[i++] });
      else mid.push({ t: '+', s: B[j++] });
    }
    while (i < n) mid.push({ t: '-', s: A[i++] });
    while (j < m) mid.push({ t: '+', s: B[j++] });
  }
  return [...a.slice(0, pre).map((s) => ({ t: ' ' as const, s })), ...mid, ...a.slice(a.length - suf).map((s) => ({ t: ' ' as const, s }))];
}

/** Unchanged runs longer than 2 × context fold into one "… N unchanged lines" row. */
export function fold(lines: DiffLine[], context = 3): DiffLine[] {
  const near = lines.map(() => false);
  lines.forEach((l, i) => {
    if (l.t === ' ') return;
    for (let k = Math.max(0, i - context); k <= Math.min(lines.length - 1, i + context); k++) near[k] = true;
  });
  const out: DiffLine[] = [];
  for (let i = 0; i < lines.length; ) {
    if (near[i]) {
      out.push(lines[i++]);
      continue;
    }
    let j = i;
    while (j < lines.length && !near[j]) j++;
    out.push({ t: '…', s: `${j - i} unchanged line${j - i === 1 ? '' : 's'}` });
    i = j;
  }
  return out;
}
