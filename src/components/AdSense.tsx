"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

let loaded = false;

/**
 * Loads the Google AdSense script (auto ads), except on pages that contain a [data-no-ads] marker
 * (18+ pages, via AgeGate): AdSense does not allow ads next to adult content. Added by hand rather
 * than with next/script, whose data-nscript attribute AdSense warns about.
 */
export default function AdSense({ client }: { client: string }) {
  const pathname = usePathname();

  useEffect(() => {
    if (loaded || document.querySelector("[data-no-ads]")) return;
    loaded = true;
    const s = document.createElement("script");
    s.async = true;
    s.crossOrigin = "anonymous";
    s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
    document.head.appendChild(s);
  }, [client, pathname]);

  return null;
}
