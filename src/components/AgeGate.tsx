"use client";

import { useEffect, useState } from "react";

const KEY = "age-confirmed-18";

/** Blocks 18+ content until the visitor confirms their age (remembered in this browser). */
export default function AgeGate({ children }: { children: React.ReactNode }) {
  const [ok, setOk] = useState<boolean | null>(null);

  useEffect(() => {
    try {
      setOk(localStorage.getItem(KEY) === "1");
    } catch {
      setOk(false);
    }
  }, []);

  const confirm = () => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
    setOk(true);
  };

  // Marker read by AdSense.tsx: never load ads on 18+ pages.
  const noAds = <span data-no-ads hidden />;

  if (ok)
    return (
      <>
        {noAds}
        {children}
      </>
    );

  return (
    <div className="relative">
      {noAds}
      <div aria-hidden className="pointer-events-none select-none blur-xl">
        {children}
      </div>
      {ok === false && (
        <div className="absolute inset-0 z-30 flex items-start justify-center pt-24">
          <div className="max-w-sm rounded-xl border border-red-500/40 bg-zinc-900 p-6 text-center shadow-2xl">
            <p className="text-4xl font-black text-red-500">18+</p>
            <p className="mt-3 text-zinc-200">මෙම අන්තර්ගතය වයස අවුරුදු 18ට වැඩි අයට පමණි.</p>
            <p className="mt-1 text-xs text-zinc-400">This content is for adults (18+) only.</p>
            <div className="mt-5 flex justify-center gap-3">
              <button onClick={confirm} className="rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-500">
                මම 18ට වැඩියි
              </button>
              <a href="/" className="rounded-md border border-white/15 px-4 py-2 text-sm text-zinc-200 hover:bg-white/5">
                ආපසු යන්න
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
