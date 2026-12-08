import { useState } from "react";
import type { TrickView } from "../shared/types.ts";
import { TRICK_METRICS, trickById } from "../shared/tricks.ts";
import { post } from "./bits.tsx";
import { NavLink } from "./NavLink.tsx";
import { go, href } from "./router.ts";

// 🎃 Trick of the week (D-776, D-786, D-790): a foldable section at the top of the Queue (it was a floating chip; a
// thing floating over the page felt like a toast you couldn't dismiss). The fold line names the trick; open = how,
// why, [Skip]. At the week's end the same section shows Moma's verdict instead, until you [Keep] or [Drop] it.

const OPEN_KEY = "stagent.trickOpen";

export function TrickSection({ trick }: { trick?: TrickView }) {
  const [open, setOpenState] = useState(
    () => localStorage.getItem(OPEN_KEY) === "1",
  ); // folded unless you opened it
  const [busy, setBusy] = useState(false);
  const flip = () => (
    localStorage.setItem(OPEN_KEY, open ? "0" : "1"),
    setOpenState(!open)
  );
  const act = (action: "skip" | "keep" | "drop") => {
    setBusy(true);
    void post("/api/trick", { action }).finally(() => setBusy(false));
  };
  const r = trick?.review;
  const tr = trickById(r ? r.id : trick?.id);
  if (!trick || !tr) return null;
  const m = TRICK_METRICS[tr.metric];
  const num = (x?: number) => (x === undefined ? "–" : `${x}${m.unit}`);
  return (
    <section className="trick-sec">
      <button
        className="fold"
        onClick={flip}
        title={
          open ? "Fold the trick of the week" : "Open the trick of the week"
        }
      >
        {open ? "▾" : "▸"} 🎃 {r ? "Last week's trick" : "Trick of the week"} ·{" "}
        <b>{tr.name}</b>
        {r && (
          <span className="muted">
            {" "}
            · {r.verdict === "helped" ? "✅ helped" : "➖ no change"}
          </span>
        )}
      </button>
      {/* always there, folded to 0 height: a grid row from 0fr to 1fr animates both ways (open AND close), no snapping */}
      <div
        className={`trick-fold ${open ? "open" : ""}`}
        aria-hidden={!open}
        inert={!open}
      >
        <div className="trick-fold-in">
          <div className="trick-card">
            <div className="trick-body">
              <div className="trick-try">{tr.how}</div>
              {r ? (
                <div className="small muted">
                  📊 {m.label}: {num(r.before)} the week before → {num(r.after)}{" "}
                  with it
                </div>
              ) : (
                <div className="small muted">
                  Try it all week. Next Monday 🛸 Moma compares your 📊 numbers
                  with this week and tells you if it helped.
                  {trick.why && (
                    <span className="trick-why">
                      Picked because:{" "}
                      {trick.why.charAt(0).toLowerCase() + trick.why.slice(1)}
                    </span>
                  )}
                </div>
              )}
              <NavLink
                className="trick-more"
                href={href("guide", "trick")}
                onGo={() => go("guide", "trick")}
              >
                📖 More in the Guide
              </NavLink>
            </div>
            <div className="trick-acts">
              {r ? (
                <>
                  <button
                    className="btn"
                    disabled={busy}
                    title="Try it one more week"
                    onClick={() => act("keep")}
                  >
                    Keep
                  </button>
                  <button
                    className="btn"
                    disabled={busy}
                    title="Moma picks a new one for this week"
                    onClick={() => act("drop")}
                  >
                    Drop
                  </button>
                </>
              ) : (
                <button
                  className="btn"
                  disabled={busy}
                  title="Not for me: Moma picks another one"
                  onClick={() => act("skip")}
                >
                  Skip
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
