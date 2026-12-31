"use client";

import { useState } from "react";
import { SMART_LINK } from "@/lib/ads";

/** How long the button stays off after a click, so repeated clicks can't start several downloads. */
const BUSY_MS = 3000;

/**
 * A plain link to the file, which the browser saves by itself, even while the ad's tab is in front.
 * The click also opens the Smartlink in a new tab: it must open during the click, before any waiting,
 * or popup blockers stop it.
 */
export default function DownloadButton({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);

  const onClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (busy) return e.preventDefault();
    if (e.ctrlKey || e.metaKey || e.shiftKey) return; // new tab / window: let the browser handle it
    if (SMART_LINK) window.open(SMART_LINK, "_blank", "noopener");
    setBusy(true);
    setTimeout(() => setBusy(false), BUSY_MS);
  };

  return (
    <a
      href={`/download/${id}`}
      rel="nofollow"
      onClick={onClick}
      aria-disabled={busy}
      aria-busy={busy}
      className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-base font-bold text-black shadow-lg shadow-brand/30 ring-2 ring-brand/40 ring-offset-2 ring-offset-zinc-900 transition hover:scale-[1.03] hover:bg-amber-300 hover:shadow-brand/50 sm:min-w-44 ${
        busy ? "pointer-events-none cursor-wait opacity-70" : ""
      }`}
    >
      {busy ? (
        <svg aria-hidden className="h-5 w-5 animate-spin" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" className="opacity-25" />
          <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
      ) : (
        <svg aria-hidden className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 4v11" />
          <path d="m6.5 10 5.5 5.5 5.5-5.5" />
          <path d="M5 20h14" />
        </svg>
      )}
      {busy ? "බාගත වෙමින්..." : "බාගත කරන්න"}
    </a>
  );
}
