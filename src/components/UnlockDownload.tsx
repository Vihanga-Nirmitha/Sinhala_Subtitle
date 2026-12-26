"use client";

import { track } from "@vercel/analytics";
import { useEffect, useState } from "react";
import DownloadButton from "@/components/DownloadButton";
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

/**
 * The download page's steps: each opens a sponsor ad in a new tab and waits 5 seconds, then the
 * download button works. The steps are plain links, so popup blockers let them through.
 */
export default function UnlockDownload({ id, fileName }: { id: string; fileName: string }) {
  const [steps, setSteps] = useState(SMART_LINK ? STEPS : 0);
  const [done, setDone] = useState(0);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [left, setLeft] = useState(WAIT_SECONDS);

  useEffect(() => {
    if (SMART_LINK && recentlyUnlocked()) setSteps(1);
  }, []);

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
    if (steps !== STEPS || done < STEPS) return;
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {}
  }, [steps, done]);

  const start = (step: number) => {
    track("download_step", { step, of: steps });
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
      {steps > 0 && (
        <p className="text-sm leading-7 text-zinc-300">
          මෙම වෙබ් අඩවිය නොමිලේ පවත්වාගෙන යන්නේ දැන්වීම් වලිනි. {steps === 1 ? "දැන්වීමක්" : "දැන්වීම් දෙකක්"} විවෘත කළ පසු බාගත
          කිරීමේ බොත්තම සක්‍රීය වේ. දැන්වීම් නව ටැබ් එකක විවෘත වේ; මෙම පිටුව වසා නොදමන්න.
        </p>
      )}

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
        <div className="flex flex-col" onClick={() => track("download_click")}>
          <DownloadButton id={id} fileName={fileName} />
        </div>
      ) : (
        <p aria-disabled className={`${row} border border-white/10 bg-white/5 text-zinc-500`}>
          🔒 බාගත කරන්න
        </p>
      )}
      <noscript>
        <a href={`/download/${id}`} rel="nofollow" className="text-brand underline">බාගත කරන්න / Download</a>
      </noscript>
    </div>
  );
}
