import type { Metadata } from "next";
import Link from "next/link";
import InfoPage from "@/components/InfoPage";
import { CONTACT_EMAIL, SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: "රහස්‍යතා ප්‍රතිපත්තිය / Privacy Policy",
  description: `What information ${SITE_NAME} collects and how it is used.`,
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <InfoPage title="Privacy policy" titleSi="රහස්‍යතා ප්‍රතිපත්තිය" updated="26 December 2026">
      <p>
        අපි හැකි තරම් අඩු තොරතුරු ප්‍රමාණයක් එකතු කරමු. උපසිරැසි බාගත කිරීමට ගිණුමක් සෑදීම අවශ්‍ය නැත.
      </p>
      <p>
        {SITE_NAME} collects as little information as possible. You do not need an account to browse or download
        subtitles.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Download counts.</strong> When a subtitle is downloaded, a counter for that subtitle goes up by one. The
          count is not linked to you.
        </li>
        <li>
          <strong>Daily download limit.</strong> To stop scripts from copying the whole site, we keep a scrambled (hashed)
          form of your IP address with the list of files downloaded from it that day. It changes every day and is deleted
          after a few days.
        </li>
        <li>
          <strong>Subtitle requests.</strong> If a search returns no results and you send a request, the search text (for
          example a film name) is saved so we know which subtitles people want. The same happens with the film name when
          a video opened in the online player matches no subtitle. Nothing that identifies you is saved with it.
        </li>
        <li>
          <strong>Messages to us.</strong> If you use the <Link href="/contact">contact form</Link> or email us, we keep
          what you write, including your name and email if you give them, so we can act on it and reply. We delete
          messages once they are dealt with.
        </li>
        <li>
          <strong>Server logs.</strong> Like every website, our hosting provider (Vercel) briefly keeps technical logs,
          such as IP address, browser type and the pages requested, for security and to keep the site running.
        </li>
      </ul>

      <h2>The online player</h2>
      <p>
        The player at /player plays a video from your own device. The video is never uploaded: it stays on your device.
        To find the matching subtitle, the player sends us only the video&apos;s file name, which we do not store. If no
        subtitle matches, we keep only the film&apos;s title (for example &ldquo;the movie 2026&rdquo;), with nothing that
        identifies you, so we know which subtitles people want.
      </p>

      <h2>Cookies and local storage</h2>
      <p>
        Our ad partner, Adsterra, and the advertisers it works with may use cookies to show ads (see{" "}
        <a href="#advertising">Advertising</a> below). We do not set any tracking cookies ourselves. We count visits
        with Vercel Analytics, which uses no cookies and does not identify you; it also counts
        clicks on the download steps. If you confirm that you are 18 or
        older to see an 18+ title, that choice is remembered in your browser&apos;s local storage only. You can clear
        cookies and local storage at any time in your browser settings.
      </p>

      <h2>Where the data is kept</h2>
      <p>
        The site runs on Vercel, and subtitles, counters and messages are stored in Google Firebase (Firestore). These
        providers process data for us under their own privacy and security terms. We never sell or share your information
        with anyone else.
      </p>

      <h2 id="advertising">Advertising / දැන්වීම්</h2>
      <p>
        මෙම වෙබ් අඩවිය නොමිලේ පවත්වාගෙන යාමට අපි Adsterra දැන්වීම් පෙන්වමු. දැන්වීම් පෙන්වීමට Adsterra සහ එහි දැන්වීම්කරුවන්
        cookies භාවිත කළ හැක.
      </p>
      <p>We show ads from Adsterra to keep this site free. In particular:</p>
      <ul>
        <li>
          Adsterra and the advertisers it works with may use cookies and similar technology to choose and measure ads,
          as described in{" "}
          <a href="https://adsterra.com/privacy-policy/" target="_blank" rel="noopener noreferrer">
            Adsterra&apos;s privacy policy
          </a>
          .
        </li>
        <li>
          Before a download, the download page asks you to open one or two ads. Each opens in a new tab. Your browser&apos;s
          local storage remembers for 5 minutes that you did this, so the next files need fewer steps. The download button
          opens one more ad in a new tab.
        </li>
        <li>
          A small notification-style ad (Adsterra&apos;s Social Bar) can appear over the page. Its script runs in the
          page itself, not in a separate frame.
        </li>
        <li>
          Banners marked &ldquo;Sponsor&rdquo; come from businesses that pay us directly. They are plain images and links; we count
          clicks on them without identifying you.
        </li>
        <li>
          The &ldquo;ඔන්ලයින් බලන්න&rdquo; (watch online) button opens the player, and also opens an ad in a new tab.
        </li>
        <li>
          You can opt out of many vendors&apos; cookies for personalised advertising at{" "}
          <a href="https://www.aboutads.info/choices/" target="_blank" rel="noopener noreferrer">
            www.aboutads.info
          </a>
          , or block third-party cookies in your browser settings.
        </li>
      </ul>

      <h2>Children</h2>
      <p>
        The site is for a general audience. Titles marked 18+ are hidden behind an age check. We do not knowingly collect
        personal information from children.
      </p>

      <h2>Your choices</h2>
      <p>
        To ask what we hold about you, or to have a message deleted, email{" "}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> or use the{" "}
        <Link href="/contact?topic=other">contact form</Link>.
      </p>

      <h2>Changes</h2>
      <p>If this policy changes, the new version will be posted on this page with a new date.</p>
    </InfoPage>
  );
}
