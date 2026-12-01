"use client";

import { useState } from "react";

/**
 * Downloads the subtitle in the background and shows a spinner until the file is saved,
 * so repeated clicks can't start several downloads. Without JavaScript it is a plain link.
 */
export default function DownloadButton({ id, fileName }: { id: string; fileName: string }) {
  const [busy, setBusy] = useState(false);
  const href = `/download/${id}`;

  const onClick = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; // new tab / window: let the browser handle it
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(href);
      if (!res.ok) throw new Error(String(res.status));
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      window.location.href = href; // fall back to a normal download
    } finally {
      setBusy(false);
    }
  };

  return (
    <a
      href={href}
      rel="nofollow"
      onClick={onClick}
      aria-disabled={busy}
      aria-busy={busy}
      className={`inline-flex shrink-0 items-center gap-2 rounded-md bg-brand px-3 py-1.5 text-sm font-semibold text-black hover:bg-amber-300 ${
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
