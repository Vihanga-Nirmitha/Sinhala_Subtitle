"use client";

import { track } from "@vercel/analytics";
import { useEffect, useState, type ReactNode } from "react";
import { SMART_LINK } from "@/lib/ads";

const STEPS = 2;
const WAIT_SECONDS = 5;
/** After a full unlock, further files need only one step for this long. */
const EASY_MS = 30 * 60_000;
const KEY = "download-unlocked-at";

function recentlyUnlocked() {
  try {
    const age = Date.now() - Number(localStorage.getItem(KEY) ?? 0);
    return age >= 0 && age < EASY_MS;
  } catch {
    return false;
  }
}

type Props = {
  /** Analytics event sent when a step is opened. */
  event: string;
  /** Text above the steps, given how many there are. */
  intro: (steps: number) => ReactNode;
  /** Label of the last button while it is still locked. */
  lockedLabel: string;
  /** Only one step within 30 minutes of a full unlock. */
  easy?: boolean;
  /** The real last button, shown once every step is done. */
  children: ReactNode;
};

/**
 * Ad steps before an action (download, subtitle request): each opens a sponsor ad in a new tab and
 * waits 5 seconds, then the last button works. The steps are plain links, so popup blockers let them through.
 */
export default function AdSteps({ event, intro, lockedLabel, easy = false, children }: Props) {
  const [steps, setSteps] = useState(SMART_LINK ? STEPS : 0);
  const [done, setDone] = useState(0);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [left, setLeft] = useState(WAIT_SECONDS);

  useEffect(() => {
    if (easy && SMART_LINK && recentlyUnlocked()) setSteps(1);
  }, [easy]);

  // Counts against the clock: browsers slow timers down while the ad's tab is in front.
  useEffect(() => {
    if (endsAt === null) return;
    const timer = setInterval(() => {
      const seconds = Math.ceil((endsAt - Date.now()) / 1000);
      if (seconds > 0) return setLeft(seconds);
      clearInterval(timer);
      setEndsAt(null);
      setDone((n) => n + 1);
    }, 200);
    return () => clearInterval(timer);
  }, [endsAt]);

  useEffect(() => {
    if (!easy || steps !== STEPS || done < STEPS) return;
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {}
  }, [easy, steps, done]);

  const start = (step: number) => {
    track(event, { step, of: steps });
    // After the click has opened the ad: changing the link during the click could cancel it.
    setTimeout(() => {
      setLeft(WAIT_SECONDS);
      setEndsAt(Date.now() + WAIT_SECONDS * 1000);
    }, 0);
  };

  const ready = done >= steps;
  const row = "flex min-h-13 w-full items-center justify-center gap-2 rounded-lg px-4 py-3 text-center font-semibold";

  return (
    <div className="space-y-3">
      {steps > 0 && <p className="text-sm leading-7 text-zinc-300">{intro(steps)}</p>}

      {Array.from({ length: steps }, (_, i) => {
        const step = i + 1;
        if (i < done) {
          return (
            <p key={step} className={`${row} border border-emerald-500/40 bg-emerald-500/10 text-emerald-300`}>
              ✓ පියවර {step} අවසන්
            </p>
          );
        }
        if (i === done && endsAt !== null) {
          return (
            <p key={step} role="status" className={`${row} border border-brand/40 bg-brand/10 text-brand`}>
              තත්පර {left}ක් රැඳෙන්න…
            </p>
          );
        }
        if (i === done) {
          return (
            <a
              key={step}
              href={SMART_LINK}
              target="_blank"
              rel="sponsored nofollow noopener"
              onClick={() => start(step)}
              className={`${row} bg-sky-500 text-black hover:bg-sky-400`}
            >
              පියවර {step}: දැන්වීම විවෘත කරන්න ↗
            </a>
          );
        }
        return (
          <p key={step} aria-disabled className={`${row} border border-white/10 bg-white/5 text-zinc-500`}>
            🔒 පියවර {step}: දැන්වීම විවෘත කරන්න
          </p>
        );
      })}

      {ready ? (
        children
      ) : (
        <p aria-disabled className={`${row} border border-white/10 bg-white/5 text-zinc-500`}>🔒 {lockedLabel}</p>
      )}
    </div>
  );
}
