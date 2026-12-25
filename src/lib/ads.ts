// Adsterra placements, from the Adsterra publisher panel (Websites → Get code). For each, copy the
// key (in atOptions / the container id) and the script URL from the code. These values are public:
// they are in every page's HTML anyway. Empty key = that slot renders nothing.
//
// Banners, native banners, the Social Bar (every public page) and the Smartlink ("watch online" button
// only). No popunder.

export interface BannerPlacement {
  key: string;
  /** The script URL from the banner code (the one after atOptions). */
  src: string;
  width: number;
  height: number;
}

export interface NativePlacement {
  key: string;
  /** The script URL from the native banner code. */
  src: string;
}

/** 728x90: desktop and tablet (screens 768px and wider). */
export const BANNER_728: BannerPlacement = {
  key: "f25bd5eef908293d4524f0d11d5d58dc",
  src: "https://bicea.org/22/f25bd5eef908293d4524f0d11d5d58dc",
  width: 728,
  height: 90,
};

/** 300x250: phones, and the fallback when the 728x90 isn't set. */
export const BANNER_300: BannerPlacement = {
  key: "d40e8a9d03a62307c7181f10b10a437e",
  src: "https://bicea.org/22/d40e8a9d03a62307c7181f10b10a437e",
  width: 300,
  height: 250,
};

/** 160x600: tall banners left and right of the page on wide screens (SideAds). */
export const BANNER_160: BannerPlacement = {
  key: "cce2ec9b07de25358dc599780872367f",
  src: "https://bicea.org/22/cce2ec9b07de25358dc599780872367f",
  width: 160,
  height: 600,
};

/** Native banner (a row of ad cards that fits the page width). */
export const NATIVE: NativePlacement = {
  key: "39054e16960a769dd391e125d8a9f0c3",
  src: "https://bicea.org/21/39054e16960a769dd391e125d8a9f0c3",
};

/** Social Bar script, loaded once per page load (SocialBar). Empty = off. */
export const SOCIAL_BAR_SRC = "https://bicea.org/14/627c5c367735de5468da793fe4d532b5";

/** Smartlink, opened in a new tab by the "watch online" button only (WatchOnlineButton). Empty = off. */
export const SMART_LINK = "https://arwf.org/4/8cba66decb89d76f8d0103baf24abadf";
