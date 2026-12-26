import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-24 text-center">
      <p className="text-6xl font-black text-brand">404</p>
      <h1 className="mt-4 text-xl font-bold text-white">පිටුව හමු නොවීය</h1>
      <p className="mt-1 text-zinc-400">Page not found.</p>
      <Link prefetch={false} href="/" className="mt-6 inline-block rounded-md bg-brand px-4 py-2 font-semibold text-black">
        මුල් පිටුවට
      </Link>
    </div>
  );
}
