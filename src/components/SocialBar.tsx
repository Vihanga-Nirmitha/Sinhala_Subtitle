"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { SOCIAL_BAR_SRC } from "@/lib/ads";

const OFF_KEY = "no-social-bar";

/**
 * Adsterra's Social Bar, on every public page. Unlike AdSlot it can't be sandboxed: its script draws
 * over the page itself, so it can read this page and its storage. It therefore never loads on /admin,
 * nor later in a tab that has opened /admin (the admin login lives in that tab's sessionStorage).
 */
export default function SocialBar() {
  const isAdmin = /^\/admin(\/|$)/.test(usePathname());

  useEffect(() => {
    if (!SOCIAL_BAR_SRC) return;
    try {
      if (isAdmin) sessionStorage.setItem(OFF_KEY, "1");
      if (sessionStorage.getItem(OFF_KEY)) return;
    } catch {
      if (isAdmin) return;
    }
    // Once per page load: it stays active while the visitor moves between pages.
    if (document.querySelector("script[data-social-bar]")) return;
    const s = document.createElement("script");
    s.src = SOCIAL_BAR_SRC;
    s.async = true;
    s.dataset.cfasync = "false";
    s.dataset.socialBar = "";
    document.body.appendChild(s);
  }, [isAdmin]);

  return null;
}
