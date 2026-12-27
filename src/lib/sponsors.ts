// Direct sponsors: one per spot. An empty spot (null) shows an "Advertise here" card, in the banner's
// size, linking to /advertise.
//
// To add a sponsor, put the banner in public/sponsors/ and fill in the spot, e.g.
//   title: { name: "Shop name", image: "/sponsors/shop.png", href: "https://example.lk/" },

export type SponsorSpot = "download" | "title" | "home";

export interface Sponsor {
  name: string;
  /** Path under public/, e.g. "/sponsors/shop.png". 300×250 spots: a 600×500 image looks sharper on phones. */
  image: string;
  /** Phone version, for spots with a phone size (home). */
  imagePhone?: string;
  href: string;
}

/** Banner sizes in pixels, shown on the empty spots and on /advertise. */
export const SPONSOR_SIZES: Record<SponsorSpot, { size: string; phone?: string }> = {
  download: { size: "300×250" },
  title: { size: "300×250" },
  home: { size: "970×90", phone: "320×100" },
};

export const SPONSORS: Record<SponsorSpot, Sponsor | null> = {
  /** Download page, under the download button. */
  download: null,
  /** Movie, series and episode pages: under the poster (computers) or the subtitle list (phones). */
  title: { name: "Lanka by Map: plan your Sri Lanka trip", image: "/sponsors/lankabymap.webp", href: "https://lankabymap.com/" },
  /** Home page, at the very top. */
  home: null,
};
