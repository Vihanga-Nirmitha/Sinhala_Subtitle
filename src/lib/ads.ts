// Adsterra placements. Fill each in from the Adsterra publisher panel (Websites → Get code): the
// key is the long id in the code, the host is the domain its invoke.js script comes from (it
// varies per account, e.g. "www.highperformanceformat.com"). These values are public: they are in
// every page's HTML anyway. Empty key = that slot renders nothing.
//
// Only banners and native banners: no popunder, social bar or direct-link ads on this site.

export interface BannerPlacement {
  key: string;
  host: string;
  width: number;
  height: number;
}

export interface NativePlacement {
  key: string;
  /** Full script URL from the native banner code, e.g. "https://pl123.effectivecpmrate.com/<key>/invoke.js". */
  src: string;
}

/** 728x90: desktop and tablet (screens 768px and wider). */
export const BANNER_728: BannerPlacement = { key: "", host: "", width: 728, height: 90 };

/** 300x250: phones, and the fallback when the 728x90 isn't set. */
export const BANNER_300: BannerPlacement = { key: "", host: "", width: 300, height: 250 };

/** Native banner (a row of ad cards that fits the page width). */
export const NATIVE: NativePlacement = { key: "", src: "" };

export const adsEnabled = () => Boolean(BANNER_728.key || BANNER_300.key || NATIVE.key);
