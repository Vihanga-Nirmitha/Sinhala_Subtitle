// Adsterra links, from the Adsterra publisher panel (Websites → Get code). These values are public:
// they are in every page's HTML anyway.
//
// Only two formats are used: the Social Bar (every public page) and the Smartlink (the "watch online"
// button, the two steps before a download or a subtitle request, and the download button itself). No banners, native ads or popunder script.
// The banner spaces are for direct sponsors: see sponsors.ts.

/** Social Bar script, loaded once per page load (SocialBar). Empty = off. */
export const SOCIAL_BAR_SRC = "https://bicea.org/14/627c5c367735de5468da793fe4d532b5";

/** Smartlink, opened in a new tab (WatchOnlineButton, AdSteps, DownloadButton). Empty = off: downloads and requests need no steps. */
export const SMART_LINK = "https://arwf.org/4/8cba66decb89d76f8d0103baf24abadf";
