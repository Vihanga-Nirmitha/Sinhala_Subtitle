/** Short Sinhala guide on using a downloaded .srt file (shown under the subtitle list). */
export default function HowToUse({ name }: { name: string }) {
  return (
    <section className="mt-8" aria-labelledby="howto-heading">
      <h2 id="howto-heading" className="mb-2 text-lg font-bold text-white">
        {name} සිංහල උපසිරැසි භාවිතා කරන්නේ කෙසේද?
      </h2>
      <ol className="list-decimal space-y-1.5 pl-5 leading-7 text-zinc-300">
        <li>ඔබේ වීඩියෝ ගොනුවේ නමේ ඇති release වර්ගය (WEB-DL, WEBRip, BluRay ආදී) බලා, ඊට ගැලපෙන උපසිරැසි ගොනුව බාගත කරන්න.</li>
        <li>.srt ගොනුව වීඩියෝ ගොනුව ඇති ෆෝල්ඩරයටම දමා, වීඩියෝ ගොනුවේ නමම දෙන්න (උදා: Movie.mp4 නම් Movie.srt).</li>
        <li>VLC හි Subtitle → Add Subtitle File, හෝ ජංගම දුරකථනයේ MX Player හි Subtitles → Open මගින්ද උපසිරැසි එක් කළ හැක.</li>
        <li>උපසිරැසි කලින් හෝ පසුව පෙන්වයි නම්, VLC හි G සහ H යතුරු වලින් කාලය ගළපන්න.</li>
      </ol>
    </section>
  );
}
