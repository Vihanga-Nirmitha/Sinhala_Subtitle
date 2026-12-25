"use client";

import Link from "next/link";
import { SMART_LINK } from "@/lib/ads";

/** Opens the web player here, and Adsterra's Smartlink in a new tab. The only place the Smartlink is used. */
export default function WatchOnlineButton({ href }: { href: string }) {
  return (
    <Link
      href={href}
      rel="nofollow"
      onClick={() => {
        if (SMART_LINK) window.open(SMART_LINK, "_blank", "noopener");
      }}
      className="whitespace-nowrap rounded-md border border-white/15 px-3 py-2 text-sm text-zinc-200 hover:border-brand hover:text-white"
    >
      ▶ ඔන්ලයින් බලන්න
    </Link>
  );
}
