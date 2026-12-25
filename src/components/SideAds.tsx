"use client";

import { useEffect, useRef, useState } from "react";
import AdSlot from "./AdSlot";
import { BANNER_160 } from "@/lib/ads";

// Per content width: how far each column sits from the page centre (half the content + 8px gap + the
// 160px ad), shown only on screens with room for it. Full class names, so Tailwind finds them.
const LAYOUT = {
  /** Most pages: the full max-w-7xl. */
  wide: { show: "min-[1640px]:block", left: "left-[calc(50%-792px)]", right: "right-[calc(50%-792px)]" },
  /** max-w-5xl: the player. */
  medium: { show: "min-[1380px]:block", left: "left-[calc(50%-680px)]", right: "right-[calc(50%-680px)]" },
  /** max-w-3xl: the text pages. */
  narrow: { show: "min-[1130px]:block", left: "left-[calc(50%-552px)]", right: "right-[calc(50%-552px)]" },
};

const AD_H = 620; // the 600px banner and its label
const TOP = 24; // space above the first banner
const PER_AD = 1000; // page height for each banner
const MAX_PER_SIDE = 4;

/**
 * Tall banners in the empty space left and right of the page: one per side for every ~1000px of page,
 * up to 4. Each stays in view while its part of the page scrolls by, then the next one takes over.
 * Where there is no room they are display:none, and AdSlot only loads a banner that nears the screen.
 * On 18+ pages, render this inside AgeGate so the ads wait for the age check.
 */
export default function SideAds({ content = "wide" }: { content?: keyof typeof LAYOUT }) {
  const marker = useRef<HTMLSpanElement>(null);
  const [area, setArea] = useState<{ top: number; height: number; count: number } | null>(null);

  // The columns cover <main>. Measured, because <main> can't be position:relative (the title pages'
  // backdrop is placed against the whole page).
  useEffect(() => {
    const main = marker.current?.closest("main");
    if (!main) return;
    const measure = () => {
      const top = main.offsetTop + TOP;
      const height = main.offsetHeight - TOP;
      const fits = height < AD_H ? 0 : Math.min(MAX_PER_SIDE, Math.max(1, Math.floor(height / PER_AD)));
      // Never drop a banner that is already there when the page gets a little shorter.
      setArea((a) => ({ top, height, count: height < AD_H ? 0 : Math.max(fits, Math.min(a?.count ?? 0, Math.floor(height / AD_H))) }));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(main);
    return () => ro.disconnect();
  }, []);

  if (!BANNER_160.key) return null;
  const { show, left, right } = LAYOUT[content];
  return (
    <>
      <span ref={marker} hidden />
      {area &&
        area.count > 0 &&
        [left, right].map((side) => (
          <div key={side} className={`absolute hidden w-40 ${show} ${side}`} style={{ top: area.top, height: area.height }}>
            {Array.from({ length: area.count }, (_, i) => (
              <div key={i} style={{ height: `${100 / area.count}%` }}>
                <div className="[@media(min-height:740px)]:sticky [@media(min-height:740px)]:top-28">
                  <AdSlot kind="rail" bare />
                </div>
              </div>
            ))}
          </div>
        ))}
    </>
  );
}
