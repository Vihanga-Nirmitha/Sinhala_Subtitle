import type { Metadata } from "next";
import InfoPage from "@/components/InfoPage";
import { CONTACT_EMAIL } from "@/lib/site";
import ContactForm from "./ContactForm";

export const metadata: Metadata = {
  title: "අප අමතන්න / Contact",
  description: "Contact SinhalaSubs: subtitle requests, corrections and copyright notices.",
  alternates: { canonical: "/contact" },
};

type Props = { searchParams: Promise<{ topic?: string }> };

export default async function ContactPage({ searchParams }: Props) {
  const { topic } = await searchParams;
  return (
    <InfoPage title="Contact us" titleSi="අප අමතන්න">
      <p>
        උපසිරැසි ඉල්ලීම්, වැරදි උපසිරැසි පිළිබඳ දැනුම්දීම් හෝ වෙනත් ඕනෑම දෙයක් සඳහා පහත පෝරමය භාවිතා කරන්න. පිළිතුරක් අවශ්‍ය නම්
        ඔබේ ඊමේල් ලිපිනය ලබා දෙන්න.
      </p>
      <p>
        Use this form for subtitle requests, corrections or anything else. Leave your email if you would like a reply.
        Copyright owners: please read our <a href="/dmca">DMCA policy</a> first.
      </p>
      <p>
        ඊමේල් / Email: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </p>
      <ContactForm defaultTopic={topic} />
    </InfoPage>
  );
}
