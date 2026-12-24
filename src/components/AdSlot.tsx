"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { BANNER_160, BANNER_300, BANNER_728, NATIVE, type BannerPlacement } from "@/lib/ads";

/**
 * One Adsterra ad, inside its own sandboxed iframe:
 * - each ad gets its own document, so several banners can share a page (Adsterra's code uses a
 *   global `atOptions`, which would clash on one page);
 * - the sandbox has no allow-top-navigation, so ads can't redirect the visitor's page; clicks still
 *   open the advertiser in a new tab. It does allow-same-origin: Adsterra's script needs cookies and
 *   localStorage and shows nothing without them (opaque origin). So nothing sensitive may live in
 *   this origin's storage: the /admin login is kept per tab (browserSessionPersistence).
 * The ad document reports its height so native ads fit without a scrollbar.
 * Loaded only when it comes near the screen, and not while an 18+ page is still behind its age check.
 */

/** True inside AgeGate's blurred preview: ads wait until the visitor confirms their age. */
export const AdsOnHold = createContext(false);

const SANDBOX = "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox";

const esc = (s: string) => s.replace(/[^A-Za-z0-9._:/-]/g, "");

function bannerDoc(p: BannerPlacement) {
  const opts = JSON.stringify({ key: p.key, format: "iframe", height: p.height, width: p.width, params: {} });
  return `<!doctype html><html><head><meta name="referrer" content="origin"><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}</style></head><body>
<script>atOptions = ${opts};</script>
<script data-cfasync="false" src="${esc(p.src)}"></script>
${HEIGHT_REPORTER}</body></html>`;
}

function nativeDoc() {
  return `<!doctype html><html><head><meta name="referrer" content="origin"><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden;font-family:system-ui,sans-serif;color:#e4e4e7}a{color:#e4e4e7}</style></head><body>
<script async data-cfasync="false" src="${esc(NATIVE.src)}"></script>
<div id="container-${esc(NATIVE.key)}"></div>
${HEIGHT_REPORTER}</body></html>`;
}

const HEIGHT_REPORTER = `<script>(function(){var last=0;function send(){var h=document.documentElement.scrollHeight;if(h!==last){last=h;parent.postMessage({adHeight:h},"*");}}new ResizeObserver(send).observe(document.documentElement);setInterval(send,1000);})();</script>`;

export default function AdSlot({
  kind = "banner",
  className = "",
  bare = false,
}: {
  /** banner: 728x90 or 300x250 by screen width; box: always 300x250; rail: 160x600. */
  kind?: "banner" | "box" | "rail" | "native";
  className?: string;
  /** No outer margin (for the player's pause overlay). */
  bare?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [doc, setDoc] = useState<{ html: string; width?: number; height: number } | null>(null);
  const onHold = useContext(AdsOnHold);

  // Pick the placement once on the client (phone or wide screen), only when the slot nears the screen.
  useEffect(() => {
    const el = box.current;
    if (!el || onHold) return;
    const choose = () => {
      if (kind === "native") return NATIVE.key && NATIVE.src ? { html: nativeDoc(), height: 260 } : null;
      const wide = window.matchMedia("(min-width: 768px)").matches;
      const p =
        kind === "rail" ? BANNER_160
        : kind === "box" ? BANNER_300
        : wide && BANNER_728.key ? BANNER_728
        : BANNER_300.key ? BANNER_300
        : BANNER_728;
      return p.key && p.src ? { html: bannerDoc(p), width: p.width, height: p.height } : null;
    };
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          setDoc(choose());
        }
      },
      { rootMargin: "400px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [kind, onHold]);

  // Native ads report their real height.
  useEffect(() => {
    if (!doc || kind !== "native") return;
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const h = Number((e.data as { adHeight?: unknown })?.adHeight);
      if (Number.isFinite(h) && h > 0 && h < 2000) setDoc((d) => (d && d.height !== h ? { ...d, height: h } : d));
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [doc, kind]);

  return (
    <aside ref={box} aria-label="Advertisement" className={`flex flex-col items-center ${doc && !bare ? "my-8" : ""} ${className}`}>
      {doc && (
        <>
          <span className="mb-1 text-[10px] uppercase tracking-wider text-zinc-500">Advertisement</span>
          <iframe
            ref={frame}
            title="Advertisement"
            sandbox={SANDBOX}
            srcDoc={doc.html}
            loading="lazy"
            scrolling="no"
            width={doc.width ?? "100%"}
            height={doc.height}
            className="max-w-full border-0"
            style={{ colorScheme: "normal" }}
          />
        </>
      )}
    </aside>
  );
}
