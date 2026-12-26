import type { Metadata } from "next";
import Link from "next/link";
import InfoPage from "@/components/InfoPage";
import { CONTACT_EMAIL, SITE_NAME } from "@/lib/site";
import { SPONSOR_SIZES } from "@/lib/sponsors";

export const metadata: Metadata = {
  title: "දැන්වීම් පළ කරන්න / Advertise with us",
  description: `Advertise your business on ${SITE_NAME}, a Sinhala subtitle site.`,
  alternates: { canonical: "/advertise" },
};

export default function AdvertisePage() {
  return (
    <InfoPage title="Advertise with us" titleSi="ඔබේ වෙළඳ දැන්වීම පළ කරන්න">
      <p>
        සිංහල උපසිරැසි සොයන චිත්‍රපට සහ කතාමාලා රසිකයන්ට ඔබේ ව්‍යාපාරය හඳුන්වා දෙන්න. එක් ස්ථානයකට එක් අනුග්‍රාහකයෙක් පමණි.
      </p>
      <p>
        Show your business to people who watch films and TV series with Sinhala subtitles. Each spot has one sponsor at a
        time, for a fixed monthly price.
      </p>

      <h2>Available spots / දැන්වීම් ස්ථාන</h2>
      <ul>
        <li><strong>Download page</strong> ({SPONSOR_SIZES.download.size} px): under the download button.</li>
        <li><strong>Movie and series pages</strong> ({SPONSOR_SIZES.title.size} px): under the poster on computers, under the subtitle list on phones.</li>
        <li><strong>Home page</strong> ({SPONSOR_SIZES.home.size} px, and {SPONSOR_SIZES.home.phone} px for phones): at the very top.</li>
      </ul>

      <h2>Contact / අමතන්න</h2>
      <p>
        මිල ගණන් සහ විස්තර දැන ගැනීමට අප අමතන්න. Contact us for rates and details.
      </p>
      <p>
        ඊමේල් / Email: <a href={`mailto:${CONTACT_EMAIL}?subject=Advertising`}>{CONTACT_EMAIL}</a>
        <br />
        <Link href="/contact?topic=sponsor">පෝරමය / Contact form</Link>
      </p>
    </InfoPage>
  );
}
