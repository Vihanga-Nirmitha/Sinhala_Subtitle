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
    <InfoPage title="Privacy policy" titleSi="රහස්‍යතා ප්‍රතිපත්තිය" updated="5 December 2026">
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
        We do not use advertising or tracking cookies, and we do not use analytics services. If you confirm that you are
        18 or older to see an 18+ title, that choice is remembered in your browser&apos;s local storage only. You can clear
        it at any time in your browser settings.
      </p>

      <h2>Where the data is kept</h2>
      <p>
        The site runs on Vercel, and subtitles, counters and messages are stored in Google Firebase (Firestore). These
        providers process data for us under their own privacy and security terms. We never sell or share your information
        with anyone else.
      </p>

      <h2>Advertising</h2>
      <p>
        The site shows no ads today. If we add advertising in the future, advertisers such as Google may use cookies to
        show ads, and we will update this policy and ask for consent where the law requires it before that happens.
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
