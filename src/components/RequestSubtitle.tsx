"use client";

import { track } from "@vercel/analytics";
import { useEffect, useRef, useState } from "react";
import { requestSubtitle } from "@/app/search/actions";
import AdSteps from "@/components/AdSteps";

/** Shown when a search finds nothing: two ad steps, then a button that sends the request, then a popup. */
export default function RequestSubtitle({ query }: { query: string }) {
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (status === "sent") dialog.current?.showModal();
  }, [status]);

  const send = async () => {
    setStatus("sending");
    try {
      const { ok } = await requestSubtitle(query);
      if (ok) track("subtitle_request");
      setStatus(ok ? "sent" : "error");
    } catch {
      setStatus("error");
    }
  };

  return (
    <div className="mx-auto mt-6 max-w-xl rounded-xl border border-white/5 bg-zinc-900 p-5 text-left">
      <h2 className="text-lg font-bold text-white">මෙම උපසිරැසිය පරිපාලකගෙන් ඉල්ලන්න</h2>
      <p className="mt-1 text-sm leading-7 text-zinc-300">
        &ldquo;{query}&rdquo; තවම අප සතුව නැත. පහත පියවර අවසන් කර ඔබට එය පරිපාලකගෙන් ඉල්ලිය හැකිය.
      </p>
      <p className="mb-4 text-sm text-zinc-400">
        We don&rsquo;t have this one yet. Complete the steps below to request it from the admin.
      </p>

      <AdSteps
        event="request_step"
        lockedLabel="ඉල්ලීම යවන්න"
        intro={() => (
          <>
            දැන්වීම් දෙකක් විවෘත කළ පසු ඉල්ලීම යැවීමේ බොත්තම සක්‍රීය වේ. දැන්වීම් නව ටැබ් එකක විවෘත වේ; මෙම පිටුව වසා නොදමන්න.
          </>
        )}
      >
        {status === "sent" ? (
          <p className="flex min-h-13 w-full items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-center font-semibold text-emerald-300">
            ✓ ඉල්ලීම යවන ලදී
          </p>
        ) : (
          <button
            type="button"
            onClick={send}
            disabled={status === "sending"}
            className="min-h-13 w-full rounded-lg bg-brand px-4 py-3 font-bold text-black hover:bg-amber-300 disabled:opacity-60"
          >
            {status === "sending" ? "යවමින්…" : "ඉල්ලීම යවන්න / Send request"}
          </button>
        )}
      </AdSteps>
      {status === "error" && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          යැවීම අසාර්ථකයි. ටික වේලාවකින් නැවත උත්සාහ කරන්න. / Sending failed. Please try again later.
        </p>
      )}

      <dialog
        ref={dialog}
        aria-labelledby="request-sent"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-white/10 bg-zinc-900 p-6 text-center text-zinc-200 backdrop:bg-black/70"
      >
        <p aria-hidden className="text-4xl text-emerald-400">✓</p>
        <h2 id="request-sent" className="mt-2 text-lg font-bold text-white">ඔබගේ ඉල්ලීම පරිපාලකට යවන ලදී</h2>
        <p className="mt-2 text-sm leading-7">
          චිත්‍රපටය දැනටමත් නිකුත් වී ඇත්නම්, &ldquo;{query}&rdquo; සඳහා සිංහල උපසිරැසි දිනයක් ඇතුළත මෙහි ලබා ගත හැකි වනු ඇත.
        </p>
        <p className="mt-2 text-sm text-zinc-400">
          Your request was sent to the admin. If it&rsquo;s already released, the subtitle will be available within a day.
        </p>
        <button
          type="button"
          autoFocus
          onClick={() => dialog.current?.close()}
          className="mt-5 rounded-md bg-brand px-6 py-2 font-semibold text-black hover:bg-amber-300"
        >
          හරි / OK
        </button>
      </dialog>
    </div>
  );
}
