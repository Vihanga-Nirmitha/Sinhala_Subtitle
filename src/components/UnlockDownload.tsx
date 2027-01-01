"use client";

import { track } from "@vercel/analytics";
import { useCallback, useEffect, useRef, useState } from "react";
import AdSteps from "@/components/AdSteps";
import DownloadButton from "@/components/DownloadButton";
import { SMART_LINK } from "@/lib/ads";

/** Asks for a start, or with one for the file's pass (see lib/server/downloadPass.ts). */
async function requestPass(id: string, start?: string): Promise<string> {
  const res = await fetch("/api/download-pass", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, start }),
  });
  if (!res.ok) throw new Error(`pass: ${res.status}`);
  const data = (await res.json()) as { start?: string; pass?: string };
  return (start ? data.pass : data.start) ?? "";
}

/** Shown once the steps are done: gets the file's pass, then shows the download button. */
function PassedDownload({ id, slug, getStart }: { id: string; slug: string; getStart: (fresh?: boolean) => Promise<string> }) {
  const [pass, setPass] = useState("");
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      let token: string;
      try {
        token = await requestPass(id, await getStart());
      } catch {
        // No start yet (connection trouble), too new or too old: take a fresh one and wait it out.
        const start = await getStart(true);
        await new Promise((resolve) => setTimeout(resolve, 5000));
        token = await requestPass(id, start);
      }
      setPass(token);
    } catch {
      setFailed(true);
    }
  }, [id, getStart]);

  useEffect(() => void load(), [load]);

  if (pass) {
    return (
      <div className="flex flex-col" onClick={() => track("download_click")}>
        <DownloadButton href={`/download/${id}?pass=${pass}&from=${slug}`} />
      </div>
    );
  }
  const row = "flex min-h-13 w-full items-center justify-center rounded-lg border border-white/10 bg-white/5 px-4 py-3 font-semibold";
  return failed ? (
    <button type="button" onClick={load} className={`${row} text-brand hover:border-brand`}>දෝෂයක් ඇති විය. නැවත උත්සාහ කරන්න</button>
  ) : (
    <p role="status" className={`${row} text-zinc-400`}>සූදානම් වෙමින්…</p>
  );
}

/** The download page's ad steps, then the download button. */
export default function UnlockDownload({ id, slug }: { id: string; slug: string }) {
  const start = useRef<Promise<string> | null>(null);
  const getStart = useCallback(
    (fresh = false) => {
      if (fresh || !start.current) start.current = requestPass(id);
      return start.current;
    },
    [id],
  );
  // Taken when the page opens, so it is old enough once the steps are done. Errors are handled in PassedDownload.
  useEffect(() => void getStart().catch(() => {}), [getStart]);

  return (
    <>
      <AdSteps
        easy
        event="download_step"
        lockedLabel="බාගත කරන්න"
        intro={(steps) => (
          <>
            මෙම වෙබ් අඩවිය නොමිලේ පවත්වාගෙන යන්නේ දැන්වීම් වලිනි. {steps === 1 ? "දැන්වීමක්" : "දැන්වීම් දෙකක්"} විවෘත කළ පසු
            බාගත කිරීමේ බොත්තම සක්‍රීය වේ. දැන්වීම් නව ටැබ් එකක විවෘත වේ; මෙම පිටුව වසා නොදමන්න.
          </>
        )}
      >
        <PassedDownload id={id} slug={slug} getStart={getStart} />
        {SMART_LINK && <p className="text-center text-xs text-zinc-400">බාගත වන විට තවත් දැන්වීමක් නව ටැබ් එකක විවෘත වේ.</p>}
      </AdSteps>
      <noscript>
        <p className="mt-3 text-sm text-zinc-300">බාගත කිරීමට JavaScript සක්‍රීය කරන්න. / Turn on JavaScript to download.</p>
      </noscript>
    </>
  );
}
