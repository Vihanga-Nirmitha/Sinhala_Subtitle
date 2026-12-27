import type { Metadata } from "next";
import Link from "next/link";
import InfoPage from "@/components/InfoPage";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: "අප ගැන / About",
  description: `About ${SITE_NAME}: free Sinhala subtitles for the latest movies and TV series.`,
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return (
    <InfoPage title={`About ${SITE_NAME}`} titleSi="අප ගැන">
      <p>
        {SITE_NAME} යනු නවතම චිත්‍රපට සහ ටීවී කතාමාලා සඳහා සිංහල උපසිරැසි නොමිලේ ලබා දෙන වෙබ් අඩවියකි. ඉංග්‍රීසි, කොරියානු, හින්දි,
        දෙමළ, තෙළිඟු සහ වෙනත් භාෂාවලින් වූ චිත්‍රපට සිංහලෙන් තේරුම් ගැනීමට සැමට අවස්ථාව ලබා දීම අපේ අරමුණයි.
      </p>
      <p>
        {SITE_NAME} offers free Sinhala subtitles for new movies and TV series in English, Korean, Hindi, Tamil, Telugu and
        other languages, so more people can enjoy them in their own language.
      </p>

      <h2>උපසිරැසි සාදන ආකාරය / How the subtitles are made</h2>
      <p>
        Each subtitle starts from an English subtitle file and is translated into everyday spoken Sinhala with the help of
        AI translation tools. The timing is kept from the original file, and every translation is checked for offensive
        words before it is published. Because the translation is automated, some lines may still be wrong. If
        you find a mistake, please <Link href="/contact?topic=fix">tell us</Link> and we will fix it.
      </p>
      <p>
        When an early &quot;theatre copy&quot; (CAM / TS / HDTC) subtitle is published, we add a subtitle for the original
        WEB-DL / BluRay release as well once it comes out, so pick the one that matches your video.
      </p>

      <h2>ඉල්ලීම් / Requests</h2>
      <p>
        ඔබට අවශ්‍ය චිත්‍රපටය සෙවීමේදී හමු නොවුණොත්, එම පිටුවෙන්ම එය පරිපාලකගෙන් ඉල්ලිය හැකිය. If a search finds
        nothing, you can request the title from that page and we try to add it soon. You can also send a request through the{" "}
        <Link href="/contact?topic=request">contact form</Link>.
      </p>

      <h2>වැදගත් / Important</h2>
      <p>
        මෙම වෙබ් අඩවියේ ඇත්තේ උපසිරැසි (.srt) ගොනු පමණි. අපි චිත්‍රපට හෝ වීඩියෝ ගොනු සපයන්නේ හෝ ඒවාට සබැඳි දෙන්නේ නැත.
      </p>
      <p>
        This site only provides subtitle text files. We do not host, stream or link to any movies or videos. Film titles,
        posters and descriptions are used only to identify which film a subtitle belongs to and remain the property of
        their owners. See our <Link href="/dmca">DMCA policy</Link> and <Link href="/privacy">privacy policy</Link>.
      </p>
    </InfoPage>
  );
}
