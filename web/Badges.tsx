import { useEffect, useState, useSyncExternalStore } from 'react';
import type { BadgeFamilyView, BadgeKind, BadgesView } from '../shared/badges.ts';
import { hhmm, post } from './bits.tsx';
import { NavLink } from './NavLink.tsx';

// 🏅 Badges (D-796…D-806): a page of their own, a header button with a "new" dot, one toast per new badge. You win
// badges, nothing else (D-796). A family shows only its name until its first tier is won; then every tier, its exact
// rule and your count show (D-800). Secrets show only once found (D-805). The server sends just that much.

let view: BadgesView | null = null;
const subs = new Set<() => void>();
/** the server's latest 🏅 view (the `badges` SSE event) */
export function setBadges(v: BadgesView): void {
  view = v;
  subs.forEach((f) => f());
}
export const useBadges = (): BadgesView | null =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => view,
  );

const TOAST_KEY = 'stagent.badgeToastAt';
const toast = (text: string) => window.dispatchEvent(new CustomEvent('stagent:toast', { detail: { text, kind: 'ok' } }));

/** 🏅 one toast per new badge (D-798); the first run's history gives one for all of them (D-806) */
export function useBadgeToasts(): void {
  const b = useBadges();
  useEffect(() => {
    if (!b) return;
    const stamp = Number(localStorage.getItem(TOAST_KEY) ?? 0);
    const fresh = b.latest.filter((x) => x.at > stamp);
    if (!fresh.length) return;
    localStorage.setItem(TOAST_KEY, String(Math.max(...fresh.map((x) => x.at))));
    const live = fresh.filter((x) => !x.past);
    if (fresh.some((x) => x.past) && b.past) toast(`🏅 ${b.past} badge${b.past === 1 ? '' : 's'} from your past. Open the 🏅 page to see them.`);
    else if (live.length === 1) toast(`🏅 New badge: ${live[0].emoji} ${live[0].name}${live[0].label ? ` · ${live[0].label}` : ''}`);
    else if (live.length) toast(`🏅 ${live.length} new badges: ${live.map((x) => x.emoji).join(' ')}`);
  }, [b]);
}

/** the 🏅 header button, next to 🐠 Pond (D-797), with a dot while something is new (D-798) */
export function BadgesButton({ on, href, onGo }: { on: boolean; href: string; onGo: () => void }) {
  const b = useBadges();
  const fresh = !on && (b?.newSince ?? 0) > 0;
  return (
    <NavLink className={`pond-chip ${on ? 'on' : ''}`} title={fresh ? `🏅 Badges: ${b!.newSince} new` : '🏅 Badges'} href={href} onGo={onGo}>
      <span className="glyph">🏅</span>
      {fresh && <span className="new-dot" aria-label="new" />}
    </NavLink>
  );
}

const KINDS: [BadgeKind, string][] = [
  ['milestone', '🏆 Milestones'],
  ['streak', '❤️‍🔥 Streak + showing up'],
  ['care', '🧘 Self-care'],
  ['tools', '🧭 Using the tools'],
  ['games', '🎮 Games'],
];

const date = (t: number) => `${new Date(t).toLocaleDateString('en-GB')} ${hhmm(t)}`;

/** 🏅 a badge = the achievement's icon in front of a 🛡️ shield (user, 2026-11-30) */
function Badge({ emoji, won }: { emoji: string; won: boolean }) {
  return (
    <span className={`shield-badge ${won ? 'won' : ''}`} aria-hidden>
      <span className="shield-badge-shield">🛡️</span>
      <span className="shield-badge-icon">{emoji}</span>
    </span>
  );
}

function FamilyCard({ f, since }: { f: BadgeFamilyView; since: number }) {
  if (!f.open || !f.tiers)
    return (
      <div className="badge-card closed" title="Not won yet. Its name is the only hint.">
        <Badge emoji={f.emoji} won={false} />
        <b>{f.name}</b>
      </div>
    );
  const next = f.tiers.find((t) => !t.at);
  const fresh = f.tiers.some((t) => t.at && t.at > since);
  const lastWon = [...f.tiers].reverse().find((t) => t.at);
  return (
    <div className={`badge-card open ${fresh ? 'fresh' : ''}`}>
      {fresh && <span className="new-dot" title="New since your last visit" />}
      <Badge emoji={f.emoji} won />
      <b>{f.name}</b>
      <div className="badge-tiers">
        {f.tiers.map((t) => (
          <span key={t.n} className={`badge-tier ${t.at ? 'won' : ''}`} title={t.at ? `${t.rule} · won ${date(t.at)}` : t.rule}>
            {t.at ? '✓ ' : ''}
            {t.label}
          </span>
        ))}
      </div>
      {next ? (
        <div className="small muted">
          Next: {next.rule} · <b>{Math.min(f.count ?? 0, next.n)}</b> / {next.n}
          <span className="badge-bar">
            <span style={{ width: `${Math.min(100, ((f.count ?? 0) / next.n) * 100)}%` }} />
          </span>
        </div>
      ) : (
        <div className="small muted">All done: {lastWon?.rule}.</div>
      )}
    </div>
  );
}

export function BadgesTab() {
  const b = useBadges();
  // what was new when you came keeps its dot this visit; you've seen it only once we know what that was
  const [since, setSince] = useState<number | null>(() => b?.seenAt ?? null);
  useEffect(() => void (since === null && b && setSince(b.seenAt)), [b, since]);
  useEffect(() => void (since !== null && post('/api/badges/seen', {})), [since]);
  if (!b || since === null) return <main className="badges-tab muted">Loading…</main>;
  const found = b.secrets.filter((s) => s.at).length;
  return (
    <main className="badges-tab">
      <div className="badges-head">
        <b>🏅 Badges</b>
        <span className="muted small">
          {b.won} won. You win badges, nothing else. A badge you don’t have yet shows only its name: that’s the hint.
        </span>
      </div>
      {KINDS.map(([kind, title]) => (
        <section key={kind}>
          <h2>{kind === 'games' ? <><span className="dark-emoji">🎮</span> Games</> : title}</h2> {/* the dark 🎮 needs its edge (like the header button) */}
          <div className="badge-grid">
            {b.families
              .filter((f) => f.kind === kind)
              .map((f) => (
                <FamilyCard key={f.id} f={f} since={since} />
              ))}
          </div>
        </section>
      ))}
      <section>
        <h2>🤫 Secrets</h2>
        <p className="muted small">{found} of {b.secrets.length} found. A secret shows only its name until you find it.</p>
        <div className="badge-grid">
          {b.secrets.map((s) =>
            s.at ? (
              <div key={s.id} className={`badge-card open ${s.at > since ? 'fresh' : ''}`} title={`Found ${date(s.at)}`}>
                {s.at > since && <span className="new-dot" title="New since your last visit" />}
                <Badge emoji={s.emoji!} won />
                <b>{s.name}</b>
                <div className="small muted">{s.rule}</div>
              </div>
            ) : (
              <div key={s.id} className="badge-card closed" title="A secret: not found yet">
                <Badge emoji="❓" won={false} />
                <b>{s.name}</b>
              </div>
            ),
          )}
        </div>
      </section>
    </main>
  );
}
