import SideAds from "./SideAds";

// Shared layout for the plain text pages (About, Privacy, DMCA, Contact).
export default function InfoPage({
  title,
  titleSi,
  updated,
  children,
}: {
  title: string;
  titleSi: string;
  updated?: string;
  children: React.ReactNode;
}) {
  return (
    <article className="mx-auto mt-8 max-w-3xl text-zinc-300">
      <SideAds content="narrow" />
      <h1 className="text-3xl font-bold text-white">{titleSi}</h1>
      <p className="mt-1 text-lg text-zinc-400">{title}</p>
      {updated && <p className="mt-2 text-xs text-zinc-500">Last updated / අවසන් වරට යාවත්කාලීන කළේ: {updated}</p>}
      <div className="mt-8 space-y-4 leading-relaxed [&_a]:text-brand [&_a:hover]:underline [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-white [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1">
        {children}
      </div>
    </article>
  );
}
