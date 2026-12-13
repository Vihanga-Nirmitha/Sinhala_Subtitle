export const SITE_NAME = process.env.NEXT_PUBLIC_SITE_NAME || "SinhalaSubs";
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.sinhalasubtitle.com").replace(/\/$/, "");
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "slsubz159@gmail.com";
export const SITE_TAGLINE_SI = "චිත්‍රපට සහ ටීවී කතාමාලා සඳහා සිංහල උපසිරැසි";
export const SITE_DESCRIPTION =
  "නවතම චිත්‍රපට සහ ටීවී කතාමාලා සඳහා සිංහල උපසිරැසි (Sinhala subtitles) නොමිලේ බාගත කරන්න. English, Hindi, Tamil, Telugu, Korean films & TV series with Sinhala subtitles.";

/** How long (seconds) public pages are cached before being rebuilt with fresh data. */
export const REVALIDATE_SECONDS = 600;

/** Google AdSense publisher id ("ca-pub-1234567890123456"). Empty = no ads, no ads.txt entry. */
export const ADSENSE_CLIENT = (process.env.NEXT_PUBLIC_ADSENSE_CLIENT || "").trim();
