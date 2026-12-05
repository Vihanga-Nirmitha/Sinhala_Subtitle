import type { Metadata } from "next";
import Link from "next/link";
import InfoPage from "@/components/InfoPage";
import { CONTACT_EMAIL, SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: "DMCA / Copyright",
  description: `How to ask ${SITE_NAME} to remove content under the DMCA or other copyright law.`,
  alternates: { canonical: "/dmca" },
};

export default function DmcaPage() {
  return (
    <InfoPage title="DMCA & copyright policy" titleSi="ප්‍රකාශන හිමිකම් ප්‍රතිපත්තිය" updated="5 December 2026">
      <p>
        {SITE_NAME} respects the rights of copyright owners. This site hosts only subtitle text files (translated dialogue
        with timings). We do not host, stream or link to any films, TV episodes or other video files.
      </p>
      <p>
        ඔබ යම් කෘතියක ප්‍රකාශන හිමිකරු වන අතර මෙම වෙබ් අඩවියේ ඇති උපසිරැසියක් ඔබේ අයිතිවාසිකම් උල්ලංඝනය කරන බව ඔබ විශ්වාස කරන්නේ නම්,
        පහත ආකාරයට අපට දන්වන්න. අපි එය ඉක්මනින් ඉවත් කරන්නෙමු.
      </p>

      <h2>How to send a takedown notice</h2>
      <p>
        Email your notice to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>, or send it through our{" "}
        <Link href="/contact?topic=copyright">contact form</Link> and choose &quot;Copyright / DMCA notice&quot;. Please
        include:
      </p>
      <ul>
        <li>the copyrighted work you believe is infringed;</li>
        <li>the exact address (URL) of each page on this site you want removed;</li>
        <li>your name, the organization you represent (if any) and an email address where we can reach you;</li>
        <li>
          a statement that you believe in good faith that the use is not authorized by the copyright owner, its agent or
          the law;
        </li>
        <li>
          a statement that the information in your notice is accurate and that you are the copyright owner or authorized to
          act on the owner&apos;s behalf.
        </li>
      </ul>

      <h2>What happens next</h2>
      <p>
        We review every complete notice and remove or disable the listed subtitles promptly, normally within 3 working
        days, and reply to the email address you give us. Incomplete notices may take longer, as we may need to ask you for
        the missing details.
      </p>

      <h2>Counter-notice</h2>
      <p>
        If a subtitle you sent us was removed and you believe that was a mistake, you can send a counter-notice by email or
        through the same form explaining why, with your contact details.
      </p>

      <h2>Repeat infringement</h2>
      <p>We permanently remove content that is the subject of repeated valid notices.</p>
    </InfoPage>
  );
}
