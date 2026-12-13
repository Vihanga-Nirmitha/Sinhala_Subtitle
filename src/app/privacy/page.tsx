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
    <InfoPage title="Privacy policy" titleSi="රහස්‍යතා ප්‍රතිපත්තිය" updated="13 December 2026">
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
          <strong>Searches that find nothing.</strong> If a search returns no results, the search text (for example a film
          name) is saved so we know which subtitles people want. Nothing that identifies you is saved with it.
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

      <h2>Cookies and local storage</h2>
      <p>
        We use Google AdSense to show ads, and Google and its partners use cookies for this (see{" "}
        <a href="#advertising">Advertising</a> below). We do not set any tracking cookies ourselves and we do not use
        analytics services. If you confirm that you are 18 or older to see an 18+ title, that choice is remembered in
        your browser&apos;s local storage only. You can clear cookies and local storage at any time in your browser
        settings.
      </p>

      <h2>Where the data is kept</h2>
      <p>
        The site runs on Vercel, and subtitles, counters and messages are stored in Google Firebase (Firestore). These
        providers process data for us under their own privacy and security terms. We never sell or share your information
        with anyone else.
      </p>

      <h2 id="advertising">Advertising / දැන්වීම්</h2>
      <p>
        මෙම වෙබ් අඩවිය නොමිලේ පවත්වාගෙන යාමට අපි Google AdSense දැන්වීම් පෙන්වමු. ඔබට ගැළපෙන දැන්වීම් පෙන්වීමට Google සහ එහි
        හවුල්කරුවන් cookies භාවිත කරයි.
      </p>
      <p>We show ads from Google AdSense to keep this site free. In particular:</p>
      <ul>
        <li>
          Third-party vendors, including Google, use cookies to serve ads based on your previous visits to this website
          and other websites.
        </li>
        <li>
          Google&apos;s use of advertising cookies enables it and its partners to serve ads to you based on your visits
          to this site and/or other sites on the Internet.
        </li>
        <li>
          You can opt out of personalised advertising in Google&apos;s{" "}
          <a href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer">
            Ads Settings
          </a>
          , or opt out of other vendors&apos; cookies for personalised advertising at{" "}
          <a href="https://www.aboutads.info/choices/" target="_blank" rel="noopener noreferrer">
            www.aboutads.info
          </a>
          .
        </li>
        <li>
          Learn more about{" "}
          <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">
            how Google uses information from sites that use its services
          </a>
          .
        </li>
      </ul>
      <p>
        Visitors in the European Economic Area, the UK and Switzerland are asked for consent before personalised ads
        are shown, and can change that choice at any time. Ads are not shown on pages with 18+ titles.
      </p>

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
