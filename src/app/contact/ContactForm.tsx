"use client";

import { useActionState } from "react";
import { sendContactMessage, type ContactState } from "./actions";

const input =
  "w-full rounded-md border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-brand focus:outline-none";

export default function ContactForm({ defaultTopic }: { defaultTopic?: string }) {
  const [state, action, pending] = useActionState<ContactState, FormData>(sendContactMessage, { status: "idle" });

  if (state.status === "sent") {
    return (
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-emerald-200">
        ඔබේ පණිවිඩය ලැබුණා, ස්තූතියි!
        <br />
        Thank you, your message was sent.
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4 rounded-xl border border-white/5 bg-zinc-900 p-5">
      <label className="block text-sm">
        <span className="mb-1 block text-zinc-300">මාතෘකාව / Topic *</span>
        <select name="topic" defaultValue={defaultTopic ?? "request"} className={input} required>
          <option value="request">උපසිරැසි ඉල්ලීමක් / Subtitle request</option>
          <option value="fix">වැරදි උපසිරැසියක් / Wrong or bad subtitle</option>
          <option value="copyright">Copyright / DMCA notice</option>
          <option value="sponsor">දැන්වීම් පළ කිරීම / Advertising</option>
          <option value="other">වෙනත් / Other</option>
        </select>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block text-zinc-300">නම / Name</span>
          <input name="name" maxLength={100} className={input} autoComplete="name" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-zinc-300">ඊමේල් / Email (for a reply)</span>
          <input name="email" type="email" maxLength={200} className={input} autoComplete="email" />
        </label>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block text-zinc-300">පිටුවේ ලිපිනය / Page address on this site</span>
        <input name="page" maxLength={500} placeholder="https://www.sinhalasubtitle.com/subtitle/..." className={input} />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-zinc-300">පණිවිඩය / Message *</span>
        <textarea name="message" required minLength={10} maxLength={5000} rows={6} className={input} />
      </label>
      {/* Honeypot for spam bots: hidden from people and screen readers. */}
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      {state.status === "error" && <p className="text-sm text-red-400">{state.message}</p>}
      <button
        disabled={pending}
        className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-black hover:bg-amber-300 disabled:opacity-50"
      >
        {pending ? "යවමින්… / Sending…" : "යවන්න / Send"}
      </button>
    </form>
  );
}
