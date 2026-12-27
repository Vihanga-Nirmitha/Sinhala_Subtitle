"use client";

import { track } from "@vercel/analytics";
import Link from "next/link";
import { SPONSOR_SIZES, SPONSORS, type SponsorSpot } from "@/lib/sponsors";
import { CONTACT_EMAIL } from "@/lib/site";

const CARD = "mx-auto max-w-full border border-dashed border-brand/40 bg-brand/5";
const BUTTON = "shrink-0 rounded-md bg-brand px-3 py-1.5 text-sm font-semibold text-black hover:bg-amber-300";

/** A direct sponsor's banner, or an "Advertise here" card of the same size while the spot is free. */
export default function SponsorSlot({ spot, className = "" }: { spot: SponsorSpot; className?: string }) {
  const sponsor = SPONSORS[spot];
  const { size, phone } = SPONSOR_SIZES[spot];
  const email = (
    <a href={`mailto:${CONTACT_EMAIL}?subject=Advertising`} className="text-xs text-zinc-400 hover:text-brand">
      {CONTACT_EMAIL}
    </a>
  );

  return (
    <aside aria-label="Sponsor" className={className}>
      {sponsor ? (
        <>
          <p className="mb-1 text-center text-[10px] uppercase tracking-wider text-zinc-500">අනුග්‍රාහක / Sponsor</p>
          <a
            href={sponsor.href}
            target="_blank"
            rel="sponsored nofollow noopener"
            onClick={() => track("sponsor_click", { spot, sponsor: sponsor.name })}
            className="block"
          >
            <picture>
              {sponsor.imagePhone && <source media="(max-width: 1023px)" srcSet={sponsor.imagePhone} />}
              <img
                src={sponsor.image}
                alt={sponsor.name}
                // Double-size images are still shown at 300×250.
                {...(spot === "home" ? {} : { width: 300, height: 250 })}
                loading={spot === "home" ? "eager" : "lazy"}
                className="mx-auto h-auto max-w-full rounded-lg"
              />
            </picture>
          </a>
        </>
      ) : spot === "home" ? (
        // 970×90 on computers, 320×100 on smaller screens.
        <div className={`${CARD} flex h-[100px] w-[320px] items-center justify-between gap-3 rounded-lg px-3 lg:h-[90px] lg:w-[970px] lg:px-6`}>
          <div className="min-w-0">
            <p className="text-sm font-bold leading-snug text-white lg:text-base">ඔබේ වෙළඳ දැන්වීම මෙහි පළ කරන්න</p>
            <p className="mt-0.5 text-xs text-zinc-400">
              Advertise here · <span className="font-semibold text-brand lg:hidden">{phone} px</span>
              <span className="hidden font-semibold text-brand lg:inline">{size} px</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-5">
            <span className="hidden lg:inline">{email}</span>
            <Link prefetch={false} href="/advertise" className={BUTTON}>විස්තර</Link>
          </div>
        </div>
      ) : (
        <div className={`${CARD} flex h-[250px] w-[300px] flex-col items-center justify-center gap-2 rounded-xl px-4 text-center`}>
          <p className="font-bold text-white">ඔබේ වෙළඳ දැන්වීම මෙහි පළ කරන්න</p>
          <p className="text-sm text-zinc-400">Advertise your business here</p>
          <p className="text-lg font-bold text-brand">{size} px</p>
          <Link prefetch={false} href="/advertise" className={BUTTON}>විස්තර / Details</Link>
          {email}
        </div>
      )}
    </aside>
  );
}
