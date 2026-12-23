"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AdSlot from "./AdSlot";
import { cueAt, parseSubtitle, toVtt, type Cue } from "@/lib/subtitle-cues";

/**
 * The web player (/player): plays a video file from the visitor's own device (it is never uploaded)
 * with a Sinhala subtitle from this site, matched by the video's file name.
 * Subtitles are drawn over the video by this component, so timing and size can be changed;
 * on iPhone's own full-screen player a <track> with the same cues takes over.
 * An ad is shown only while the video is paused, never during playback.
 */

type TitleInfo = { slug: string; title: string; year?: number; type: string; adult: boolean };
type SubInfo = { id: string; season: number | null; episode: number | null; release: string; fileName: string; score?: number };
type Chosen = { id?: string; label: string; detail: string; slug?: string };

const CTRL = "rounded bg-black/60 px-2.5 py-1 text-sm font-medium text-white hover:bg-black/80";
const AD_EVERY_MS = 90_000; // a fresh pause ad at most every 90 seconds

const epCode = (s: SubInfo) =>
  s.episode != null ? `S${String(s.season ?? 1).padStart(2, "0")}E${String(s.episode).padStart(2, "0")}` : "";
const titleLabel = (t: TitleInfo) => `${t.title}${t.year ? ` (${t.year})` : ""}`;

export default function Player({ initialSlug, initialSubId }: { initialSlug?: string; initialSubId?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoName, setVideoName] = useState("");
  const [dragging, setDragging] = useState(false);

  const [matching, setMatching] = useState(false);
  const [results, setResults] = useState<{ title: TitleInfo; titleScore: number; subs: SubInfo[] }[] | null>(null);
  const [picker, setPicker] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<TitleInfo[] | null>(null);
  const [browse, setBrowse] = useState<{ title: TitleInfo; subs: SubInfo[] } | null>(null);

  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [cues, setCues] = useState<Cue[]>([]);
  const [subLoading, setSubLoading] = useState(false);
  const [message, setMessage] = useState("");

  const [offset, setOffset] = useState(0);
  const [scale, setScale] = useState(1);
  const [line, setLine] = useState("");
  const [boxH, setBoxH] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);

  const [paused, setPaused] = useState(true);
  const [adKey, setAdKey] = useState(0);
  const [adInside, setAdInside] = useState(true);
  const lastAd = useRef(0);

  const [problem, setProblem] = useState<"" | "format" | "audio">("");
  const fromLink = useRef(false);
  // Each subtitle choice gets a number; a slow download finishing after a newer choice is dropped.
  const choice = useRef(0);

  // ---- loading a subtitle ----
  const loadSub = useCallback(async (sub: SubInfo, title: TitleInfo) => {
    const mine = ++choice.current;
    setSubLoading(true);
    setMessage("");
    try {
      const res = await fetch(`/download/${sub.id}`);
      if (mine !== choice.current) return;
      if (res.status === 429) throw new Error("බොහෝ ඉල්ලීම්. විනාඩි කිහිපයකින් නැවත උත්සාහ කරන්න.");
      if (!res.ok) throw new Error("උපසිරැසිය ලබා ගත නොහැකි විය.");
      const parsed = parseSubtitle(await res.text());
      if (mine !== choice.current) return;
      if (!parsed.length) throw new Error("උපසිරැසි ගොනුව කියවිය නොහැක.");
      setCues(parsed);
      setOffset(0);
      setChosen({
        id: sub.id,
        slug: title.slug,
        label: titleLabel(title),
        detail: [epCode(sub), sub.release || sub.fileName].filter(Boolean).join(" · "),
      });
      setPicker(false);
    } catch (e) {
      if (mine === choice.current) setMessage(e instanceof Error ? e.message : "දෝෂයක් ඇති විය.");
    } finally {
      if (mine === choice.current) setSubLoading(false);
    }
  }, []);

  const openTitle = useCallback(async (slug: string, preselect?: string) => {
    const res = await fetch(`/api/player/find?slug=${encodeURIComponent(slug)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as { title: TitleInfo; subs: SubInfo[] };
    setBrowse(data);
    const pick = data.subs.find((s) => s.id === preselect) ?? (data.subs.length === 1 ? data.subs[0] : undefined);
    if (pick) {
      fromLink.current = true;
      await loadSub(pick, data.title);
    }
    return data;
  }, [loadSub]);

  // Came from a title page's "Play" link: that subtitle is already chosen.
  useEffect(() => {
    if (initialSlug) void openTitle(initialSlug, initialSubId);
  }, [initialSlug, initialSubId, openTitle]);

  // ---- choosing the video ----
  const pickVideo = async (file: File) => {
    const mine = choice.current;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoUrl(URL.createObjectURL(file));
    setVideoName(file.name);
    setProblem("");
    setPaused(true);
    setMatching(true);
    setResults(null);
    try {
      const res = await fetch(`/api/player/find?name=${encodeURIComponent(file.name)}`);
      const data = res.ok ? ((await res.json()) as { results: { title: TitleInfo; titleScore: number; subs: SubInfo[] }[] }) : { results: [] };
      setResults(data.results);
      const best = data.results[0];
      if (fromLink.current || mine !== choice.current) return; // a subtitle was already chosen meanwhile
      if (best && best.titleScore >= 60 && best.subs.length) await loadSub(best.subs[0], best.title);
      else setPicker(true);
    } finally {
      setMatching(false);
    }
  };

  const onOwnFile = async (file: File) => {
    const mine = ++choice.current;
    const parsed = parseSubtitle(await file.text());
    if (mine !== choice.current) return;
    setSubLoading(false);
    if (!parsed.length) return setMessage("උපසිරැසි ගොනුව කියවිය නොහැක.");
    setCues(parsed);
    setOffset(0);
    setChosen({ label: file.name, detail: "ඔබේ ගොනුව" });
    setPicker(false);
  };

  // ---- manual search ----
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return setFound(null);
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/player/find?q=${encodeURIComponent(q)}`, { signal: ctl.signal });
        if (res.ok) setFound(((await res.json()) as { titles: TitleInfo[] }).titles);
      } catch {}
    }, 300);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [query]);

  // ---- drawing the subtitle ----
  // One loop per video, reading the latest cues and offset from refs. (Before, every timeupdate
  // started another loop, and loops left over from an old offset kept drawing the old line.)
  const cuesRef = useRef(cues);
  const offsetRef = useRef(offset);
  const drawRef = useRef<() => void>(() => {});
  useEffect(() => {
    cuesRef.current = cues;
    offsetRef.current = offset;
    drawRef.current();
  }, [cues, offset]);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let raf = 0;
    const draw = () => {
      const list = cuesRef.current;
      const i = cueAt(list, v.currentTime - offsetRef.current);
      setLine(i >= 0 ? list[i].text : ""); // same text: React skips the re-render
    };
    const loop = () => {
      draw();
      raf = v.paused || v.ended ? 0 : requestAnimationFrame(loop);
    };
    const start = () => {
      if (!raf) raf = requestAnimationFrame(loop);
    };
    drawRef.current = draw;
    draw();
    v.addEventListener("play", start);
    v.addEventListener("seeked", draw);
    v.addEventListener("timeupdate", draw);
    if (!v.paused) start();
    return () => {
      cancelAnimationFrame(raf);
      raf = 0;
      drawRef.current = () => {};
      v.removeEventListener("play", start);
      v.removeEventListener("seeked", draw);
      v.removeEventListener("timeupdate", draw);
    };
  }, [videoUrl]);

  // Text size follows the player's height.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxH(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [videoUrl]);

  // Same cues as a <track>, used only by the browser's own full-screen player (iPhone).
  const vttUrl = useMemo(
    () => (cues.length ? URL.createObjectURL(new Blob([toVtt(cues, offset)], { type: "text/vtt" })) : ""),
    [cues, offset],
  );
  useEffect(() => () => { if (vttUrl) URL.revokeObjectURL(vttUrl); }, [vttUrl]);

  const setTrackMode = (mode: TextTrackMode) => {
    const tracks = video.current?.textTracks;
    if (tracks) for (const t of Array.from(tracks)) t.mode = mode;
  };

  useEffect(() => {
    const onFs = () => {
      setFullscreen(document.fullscreenElement === wrap.current);
      // The video element itself went full screen (not our wrapper): our overlay is hidden, use the track.
      setTrackMode(document.fullscreenElement === video.current ? "showing" : "hidden");
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // iPhone's own full-screen player can't show our overlay: switch the <track> on while it is open.
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const on = () => setTrackMode("showing");
    const off = () => setTrackMode("hidden");
    v.addEventListener("webkitbeginfullscreen", on);
    v.addEventListener("webkitendfullscreen", off);
    return () => {
      v.removeEventListener("webkitbeginfullscreen", on);
      v.removeEventListener("webkitendfullscreen", off);
    };
  }, [videoUrl]);

  const skip = (seconds: number) => {
    const v = video.current;
    if (!v) return;
    const end = Number.isFinite(v.duration) ? v.duration : Infinity;
    v.currentTime = Math.min(Math.max(0, v.currentTime + seconds), end);
  };

  // Keyboard: ← / → skip 10 s, ↑ / ↓ volume, Space play / pause (J / L skip too).
  // Caught before the video's own key handling, so a key never acts twice.
  const [flash, setFlash] = useState("");
  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const showFlash = (text: string) => {
    setFlash(text);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(""), 900);
  };

  useEffect(() => {
    if (!videoUrl) return;
    const onKey = (e: KeyboardEvent) => {
      const v = video.current;
      if (!v || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      let handled = true;
      switch (e.key) {
        case "ArrowLeft":
        case "j":
        case "J":
          skip(-10);
          showFlash("↺ 10s");
          break;
        case "ArrowRight":
        case "l":
        case "L":
          skip(10);
          showFlash("10s ↻");
          break;
        case "ArrowUp":
        case "ArrowDown": {
          const vol = Math.min(1, Math.max(0, Math.round((v.volume + (e.key === "ArrowUp" ? 0.1 : -0.1)) * 10) / 10));
          v.volume = vol;
          v.muted = vol === 0;
          showFlash(`${vol === 0 ? "🔇" : "🔊"} ${Math.round(vol * 100)}%`);
          break;
        }
        case " ":
        case "Spacebar":
          if (e.repeat) break;
          if (v.paused) void v.play();
          else v.pause();
          break;
        default:
          handled = false;
      }
      if (handled) {
        e.preventDefault(); // no page scroll, no button press, no second skip by the video itself
        e.stopPropagation();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [videoUrl]);

  const toggleFullscreen = () => {
    const el = wrap.current;
    const v = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) return void document.exitFullscreen();
    if (el?.requestFullscreen) return void el.requestFullscreen().catch(() => v?.webkitEnterFullscreen?.());
    v?.webkitEnterFullscreen?.(); // iPhone
  };

  // ---- pause ad ----
  const onPause = () => {
    const v = video.current;
    setPaused(true);
    if (!v || v.currentTime < 1) return;
    const box = wrap.current;
    const wide = window.matchMedia("(min-width: 768px)").matches;
    const w = box?.clientWidth ?? 0;
    const h = box?.clientHeight ?? 0;
    setAdInside(wide ? w >= 740 && h >= 180 : w >= 310 && h >= 320);
    if (Date.now() - lastAd.current >= AD_EVERY_MS) {
      lastAd.current = Date.now();
      setAdKey((k) => k + 1);
    }
  };

  // ---- formats the browser can't play ----
  const onPlaying = () => {
    setPaused(false);
    setTimeout(() => {
      const v = video.current as (HTMLVideoElement & { webkitAudioDecodedByteCount?: number; mozHasAudio?: boolean }) | null;
      if (!v || v.paused || v.currentTime < 2) return;
      if (v.videoWidth === 0) setProblem("format");
      else if (v.webkitAudioDecodedByteCount === 0 || v.mozHasAudio === false) setProblem("audio");
    }, 4000);
  };

  const fontPx = Math.max(14, Math.round((boxH || 360) * 0.048 * scale));
  const showAd = paused && adKey > 0;

  return (
    <div>
      {!videoUrl ? (
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files[0];
            if (f) void pickVideo(f);
          }}
          className={`flex aspect-video w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-6 text-center ${
            dragging ? "border-brand bg-brand/10" : "border-white/15 bg-zinc-900 hover:border-brand/60"
          }`}
        >
          <span className="text-5xl text-brand">▶</span>
          <span className="rounded-md bg-brand px-5 py-2.5 font-semibold text-black">වීඩියෝ ගොනුව තෝරන්න</span>
          <span className="text-sm text-zinc-400">හෝ මෙතැනට ඇදගෙන එන්න · ඔබේ වීඩියෝව ඔබේ උපාංගයෙන් පිටතට යන්නේ නැත</span>
          {chosen && <span className="text-sm text-zinc-300">තෝරාගත් උපසිරැසිය: {chosen.label} · {chosen.detail}</span>}
          <input
            type="file"
            accept="video/*,.mkv,.avi,.mov,.m4v,.webm"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void pickVideo(f);
            }}
          />
        </label>
      ) : (
        <div ref={wrap} className={`relative w-full overflow-hidden bg-black ${fullscreen ? "flex h-full items-center" : "rounded-lg"}`}>
          <video
            ref={video}
            src={videoUrl}
            controls
            playsInline
            controlsList="nofullscreen nodownload"
            className={`w-full ${fullscreen ? "h-full" : "max-h-[80vh]"}`}
            onPause={onPause}
            onPlay={() => setPaused(false)}
            onPlaying={onPlaying}
            onError={() => setProblem("format")}
            onLoadedMetadata={() => setTrackMode("hidden")}
          >
            {vttUrl && <track kind="subtitles" srcLang="si" label="සිංහල" src={vttUrl} />}
          </video>

          {flash && (
            <div className="pointer-events-none absolute left-1/2 top-[12%] z-10 -translate-x-1/2 rounded-md bg-black/70 px-3 py-1.5 text-lg font-semibold text-white">
              {flash}
            </div>
          )}

          {line && (
            <div
              className="pointer-events-none absolute inset-x-0 flex justify-center px-[6%] text-center"
              style={{ bottom: fullscreen ? "max(9%, 64px)" : "max(14%, 56px)" }} // above the video's own control bar
            >
              <span
                className="whitespace-pre-line rounded bg-black/55 px-2 py-0.5 leading-snug text-white [box-decoration-break:clone]"
                style={{ fontSize: fontPx, textShadow: "0 0 3px #000, 0 0 3px #000" }}
              >
                {line}
              </span>
            </div>
          )}

          <div
            className={`absolute right-2 top-2 z-10 flex gap-1.5 transition ${paused ? "opacity-100" : "opacity-40 hover:opacity-100"}`}
          >
            <button type="button" onClick={() => skip(-10)} aria-label="තත්පර 10ක් පසුපසට / Back 10 seconds" className={CTRL}>
              ↺ 10
            </button>
            <button type="button" onClick={() => skip(10)} aria-label="තත්පර 10ක් ඉදිරියට / Forward 10 seconds" className={CTRL}>
              10 ↻
            </button>
            <button type="button" onClick={toggleFullscreen} aria-label="සම්පූර්ණ තිරය / Full screen" className={CTRL}>
              {fullscreen ? "✕" : "⛶"}
            </button>
          </div>

          {/* Pause ad: stays loaded between pauses, a fresh one at most every 90 s. */}
          {adKey > 0 && adInside && (
            <div
              className={`absolute inset-0 flex-col items-center justify-center gap-3 bg-black/75 ${showAd ? "flex" : "hidden"}`}
              onClick={(e) => {
                if (e.target === e.currentTarget) void video.current?.play();
              }}
            >
              <AdSlot key={adKey} bare />
              <button
                type="button"
                onClick={() => void video.current?.play()}
                className="rounded-md bg-brand px-5 py-2 font-semibold text-black hover:bg-amber-300"
              >
                ▶ දිගටම බලන්න
              </button>
            </div>
          )}
        </div>
      )}

      {/* Small screens: the pause ad goes under the video instead of over it. */}
      {videoUrl && adKey > 0 && !adInside && (
        <div className={showAd ? "block" : "hidden"}>
          <AdSlot key={adKey} />
        </div>
      )}

      {problem && (
        <p className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
          {problem === "audio"
            ? "ශබ්දය නැද්ද? මෙම ගොනුවේ ශබ්ද ආකෘතිය (AC3 / DTS) browser වලට සහාය නොදක්වයි."
            : "මෙම වීඩියෝ ආකෘතිය browser එකේ ධාවනය කළ නොහැක."}{" "}
          උපසිරැසිය බාගත කර VLC හෝ MX Player වලින් බලන්න.
          {chosen?.id && (
            <>
              {" "}
              <a href={`/download/${chosen.id}`} rel="nofollow" className="font-semibold text-brand underline">
                උපසිරැසිය බාගන්න
              </a>
            </>
          )}
        </p>
      )}

      {/* Subtitle bar */}
      <div className="mt-4 rounded-lg border border-white/10 bg-zinc-900 p-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1">
            <p className="text-xs uppercase tracking-wider text-zinc-500">සිංහල උපසිරැසිය</p>
            <p className="truncate font-medium text-white">
              {matching
                ? "උපසිරැසි සොයමින්…"
                : subLoading
                  ? "උපසිරැසිය ලබා ගනිමින්…"
                  : chosen
                    ? `${chosen.label}`
                    : videoUrl
                      ? "ගැලපෙන උපසිරැසියක් හමු නොවීය"
                      : "වීඩියෝවක් තෝරන්න"}
            </p>
            {chosen && !matching && <p className="truncate text-xs text-zinc-400">{chosen.detail}</p>}
          </div>
          <button
            type="button"
            onClick={() => setPicker((p) => !p)}
            className="rounded-md border border-white/15 px-3 py-1.5 text-sm text-zinc-200 hover:border-brand hover:text-white"
          >
            {chosen ? "වෙනස් කරන්න" : "උපසිරැසිය තෝරන්න"}
          </button>
        </div>

        {chosen && cues.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-zinc-300">
            <span className="text-zinc-500">කාලය:</span>
            <button type="button" onClick={() => setOffset((o) => +(o - 0.5).toFixed(1))} className="rounded bg-white/5 px-2.5 py-1 hover:bg-white/10">
              −0.5s කලින්
            </button>
            <span className="w-14 text-center tabular-nums">{offset > 0 ? "+" : ""}{offset.toFixed(1)}s</span>
            <button type="button" onClick={() => setOffset((o) => +(o + 0.5).toFixed(1))} className="rounded bg-white/5 px-2.5 py-1 hover:bg-white/10">
              +0.5s පසුව
            </button>
            <span className="ml-3 text-zinc-500">අකුරු:</span>
            <button type="button" onClick={() => setScale((s) => Math.max(0.6, +(s - 0.1).toFixed(1)))} className="rounded bg-white/5 px-2.5 py-1 hover:bg-white/10">
              A−
            </button>
            <button type="button" onClick={() => setScale((s) => Math.min(2, +(s + 0.1).toFixed(1)))} className="rounded bg-white/5 px-2.5 py-1 hover:bg-white/10">
              A+
            </button>
            {videoUrl && (
              <label className="ml-auto cursor-pointer text-xs text-zinc-400 hover:text-white">
                වෙනත් වීඩියෝවක්
                <input
                  type="file"
                  accept="video/*,.mkv,.avi,.mov,.m4v,.webm"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      fromLink.current = false;
                      void pickVideo(f);
                    }
                  }}
                />
              </label>
            )}
          </div>
        )}

        {message && <p className="mt-3 text-sm text-red-400">{message}</p>}

        {picker && (
          <div className="mt-4 space-y-4 border-t border-white/10 pt-4">
            {videoName && results && results.some((r) => r.subs.length) && (
              <div>
                <p className="mb-2 text-sm text-zinc-400">
                  <span className="text-zinc-500">ගැලපෙන උපසිරැසි:</span> {videoName}
                </p>
                <SubList groups={results.filter((r) => r.subs.length)} current={chosen?.id} onPick={loadSub} />
              </div>
            )}

            <div>
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setBrowse(null);
                }}
                placeholder="චිත්‍රපටයේ / කතාමාලාවේ නම…"
                className="w-full rounded-md border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-brand focus:outline-none"
              />
              {found && !browse && (
                <ul className="mt-2 max-h-64 overflow-y-auto rounded-md border border-white/10">
                  {found.length === 0 && <li className="p-3 text-sm text-zinc-500">හමු නොවීය.</li>}
                  {found.map((t) => (
                    <li key={t.slug}>
                      <button
                        type="button"
                        onClick={() => void openTitle(t.slug)}
                        className="block w-full px-3 py-2 text-left text-sm text-zinc-200 hover:bg-white/5"
                      >
                        {titleLabel(t)}
                        {t.type === "tv" && <span className="ml-2 text-xs text-zinc-500">TV</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {browse && (
                <div className="mt-2">
                  <SubList groups={[browse]} current={chosen?.id} onPick={loadSub} />
                </div>
              )}
            </div>

            <label className="inline-block cursor-pointer text-sm text-zinc-400 hover:text-white">
              ඔබේම උපසිරැසි ගොනුවක් (.srt / .vtt / .ass) →
              <input
                type="file"
                accept=".srt,.vtt,.ass,.ssa"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onOwnFile(f);
                }}
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}

function SubList({
  groups,
  current,
  onPick,
}: {
  groups: { title: TitleInfo; subs: SubInfo[] }[];
  current?: string;
  onPick: (s: SubInfo, t: TitleInfo) => void;
}) {
  return (
    <div className="max-h-72 space-y-3 overflow-y-auto">
      {groups.map(({ title, subs }) => (
        <div key={title.slug}>
          <p className="mb-1 text-sm font-semibold text-white">{titleLabel(title)}</p>
          {subs.length === 0 ? (
            <p className="text-sm text-zinc-500">උපසිරැසි නැත.</p>
          ) : (
            <ul className="divide-y divide-white/5 rounded-md border border-white/10">
              {subs.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => onPick(s, title)}
                    className={`block w-full px-3 py-2 text-left text-sm hover:bg-white/5 ${s.id === current ? "text-brand" : "text-zinc-300"}`}
                  >
                    {epCode(s) && <span className="mr-2 font-semibold">{epCode(s)}</span>}
                    <span className="break-all">{s.release || s.fileName}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}
