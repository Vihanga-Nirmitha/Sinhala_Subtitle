import type { Metadata } from "next";
import Link from "next/link";
import InfoPage from "@/components/InfoPage";
import { CONTACT_EMAIL, SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: "භාවිත කොන්දේසි / Terms of Use",
  description: `The terms for using ${SITE_NAME} and its Sinhala subtitles.`,
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <InfoPage title="Terms of use" titleSi="භාවිත කොන්දේසි" updated="26 December 2026">
      <p>
        මෙම වෙබ් අඩවිය භාවිත කිරීමෙන් ඔබ පහත කොන්දේසිවලට එකඟ වේ. By using {SITE_NAME} you agree to these terms. If you
        do not agree, please do not use the site.
      </p>

      <h2>What the site provides</h2>
      <p>
        {SITE_NAME} provides Sinhala subtitle text files (.srt) for personal, non-commercial use, free of charge. We do
        not host, stream, sell or link to any films, TV episodes or other video files. You are responsible for watching
        only video that you have the right to watch.
      </p>

      <h2>Using the subtitles</h2>
      <ul>
        <li>You may download subtitles and use them with your own copy of a film or episode.</li>
        <li>
          Please do not re-upload our subtitles to other websites, sell them, or present them as your own work without
          permission.
        </li>
        <li>Do not use automated tools to download the site in bulk or to put heavy load on it.</li>
      </ul>

      <h2>Accuracy</h2>
      <p>
        Subtitles are translated with the help of AI tools and checked before publishing, but some lines may be wrong or
        out of sync. The site and its files are provided &quot;as is&quot;, without warranties of any kind. If you find a
        mistake, please <Link href="/contact?topic=fix">tell us</Link>.
      </p>

      <h2>18+ titles</h2>
      <p>
        Some titles are marked 18+ and are shown only after you confirm that you are at least 18 years old. Do not
        confirm this if you are younger.
      </p>

      <h2>Copyright</h2>
      <p>
        Film names, posters and descriptions belong to their owners and are used only to identify which film a subtitle
        belongs to. If you own the rights to a work and want something removed, see our{" "}
        <Link href="/dmca">DMCA policy</Link>.
      </p>

      <h2>Advertising and other sites</h2>
      <p>
        The site shows ads from Adsterra and direct sponsors, and asks you to open ads before a download, as described in our <Link href="/privacy">privacy policy</Link>. We are
        not responsible for the content of ads or of other websites they link to.
      </p>

      <h2>Limitation of liability</h2>
      <p>
        To the extent the law allows, {SITE_NAME} is not liable for any loss or damage that comes from using the site or
        its subtitles.
      </p>

      <h2>Changes and contact</h2>
      <p>
        We may update these terms. The new version will be posted on this page with a new date. Questions:{" "}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> or the <Link href="/contact">contact form</Link>.
      </p>
    </InfoPage>
  );
}
