import type { Metadata } from "next";
import AdSlot from "@/components/AdSlot";
import Player from "@/components/Player";
import SideAds from "@/components/SideAds";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: "සිංහල උපසිරැසි සමඟ චිත්‍රපට බලන්න / Online Player",
  description: `Play a movie or episode from your own device with Sinhala subtitles from ${SITE_NAME}, matched automatically. Nothing is uploaded.`,
  alternates: { canonical: "/player" },
};

type Props = { searchParams: Promise<{ t?: string; s?: string }> };

export default async function PlayerPage({ searchParams }: Props) {
  const { t, s } = await searchParams;
  const slug = t && /^[a-z0-9-]{1,120}$/.test(t) ? t : undefined;
  const subId = s && /^[A-Za-z0-9_-]{1,64}$/.test(s) ? s : undefined;

  return (
    <div className="mx-auto max-w-5xl">
      <SideAds content="medium" />
      <h1 className="mt-8 text-2xl font-bold text-white">සිංහල උපසිරැසි සමඟ චිත්‍රපට බලන්න</h1>
      <p className="mt-2 text-zinc-400">
        ඔබේ උපාංගයේ ඇති චිත්‍රපටය හෝ කථාංගය තෝරන්න. ගොනුවේ නමෙන් ගැලපෙන සිංහල උපසිරැසිය ස්වයංක්‍රීයව පෙන්වයි. වීඩියෝව කොහේවත්
        upload වන්නේ නැත.
      </p>

      {/* Not on phones: there it would push the player off the first screen. */}
      <div className="hidden md:block">
        <AdSlot />
      </div>

      <div className="mt-6">
        <Player initialSlug={slug} initialSubId={subId} />
      </div>

      <AdSlot />

      <section className="mt-8" aria-labelledby="player-help">
        <h2 id="player-help" className="mb-2 text-lg font-bold text-white">
          ප්ලේයරය භාවිතා කරන්නේ කෙසේද?
        </h2>
        <ul className="list-disc space-y-1.5 pl-5 leading-7 text-zinc-300">
          <li>වීඩියෝ ගොනුවේ මුල් නම (උදා: Movie.2026.1080p.WEB-DL.mkv) වෙනස් නොකළොත් හොඳම උපසිරැසිය හමු වේ.</li>
          <li>උපසිරැසි කලින් හෝ පසුව පෙන්වයි නම්, “කාලය” බොත්තම් වලින් ගළපන්න.</li>
          <li>MP4 සහ බොහෝ MKV ගොනු වැඩ කරයි. AC3 / DTS ශබ්දය ඇති ගොනු වල browser එකේ ශබ්දය නොඇසිය හැක. එවිට උපසිරැසිය බාගත කර VLC හෝ MX Player භාවිතා කරන්න.</li>
          <li>යතුරුපුවරුව: ← / → තත්පර 10ක් පසුපසට / ඉදිරියට, ↑ / ↓ ශබ්දය, Space නවත්වන්න / ධාවනය කරන්න.</li>
          <li>නිවැරදි උපසිරැසිය හමු නොවුණොත් “වෙනස් කරන්න” ඔබා නමෙන් සොයන්න.</li>
        </ul>
      </section>

      {/* Two 300x250 side by side, one on phones. */}
      <div className="flex justify-center gap-6">
        <AdSlot kind="box" />
        <div className="hidden md:block">
          <AdSlot kind="box" />
        </div>
      </div>

      <AdSlot kind="native" />
    </div>
  );
}
