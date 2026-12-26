"use client";

import { useCallback, useEffect, useState } from "react";
import {
  browserSessionPersistence,
  getAuth,
  onAuthStateChanged,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import {
  deleteContactMessages,
  deleteSubtitle,
  listContactMessages,
  deleteTitle,
  listSubtitles,
  loadSearchIndex,
  loadTitle,
  MAX_FILE_BYTES,
  saveTitle,
  uploadSubtitles,
  type ContactMessageItem,
  type UploadItem,
} from "@/lib/admin-api";
import { buildCategories, LANGUAGES } from "@/lib/categories";
import { getDb, getFirebaseApp, isFirebaseConfigured } from "@/lib/firebase";
import { episodeCode, formatBytes, parseEpisode, slugify } from "@/lib/format";
import type { SearchEntry, Subtitle, TitleType } from "@/lib/types";

const input =
  "w-full rounded-md border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-brand focus:outline-none";
const btn = "rounded-md bg-brand px-4 py-2 text-sm font-semibold text-black hover:bg-amber-300 disabled:opacity-50";
const btnGhost = "rounded-md border border-white/15 px-3 py-1.5 text-sm text-zinc-200 hover:bg-white/5";
const card = "rounded-xl border border-white/5 bg-zinc-900 p-5";

export default function AdminPage() {
  if (!isFirebaseConfigured) {
    return (
      <div className={`${card} mx-auto mt-10 max-w-lg`}>
        <h1 className="text-xl font-bold text-white">Admin</h1>
        <p className="mt-2 text-sm text-zinc-300">
          Firebase is not configured. Copy <code>.env.example</code> to <code>.env.local</code>, add your Firebase
          keys and restart the dev server. See README.md for the full setup steps.
        </p>
      </div>
    );
  }
  return <AdminApp />;
}

function AdminApp() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  // The login is kept only in this tab (sessionStorage), not in storage every page of the site can
  // read: the Social Bar ad script runs on this origin, so it must not find an admin token there.
  // setPersistence also moves an older saved login out of IndexedDB.
  useEffect(() => {
    void setPersistence(getAuth(getFirebaseApp()), browserSessionPersistence).catch(() => {});
  }, []);

  useEffect(
    () =>
      onAuthStateChanged(getAuth(getFirebaseApp()), async (u) => {
        setUser(u);
        setIsAdmin(null);
        if (u) {
          const snap = await getDoc(doc(getDb(), "admins", u.uid)).catch(() => null);
          setIsAdmin(!!snap?.exists());
        }
      }),
    [],
  );

  if (user === undefined) return <p className="mt-10 text-zinc-400">Loading…</p>;
  if (!user) return <Login />;
  if (isAdmin === null) return <p className="mt-10 text-zinc-400">Checking permissions…</p>;
  if (!isAdmin) {
    return (
      <div className={`${card} mx-auto mt-10 max-w-lg`}>
        <h1 className="text-xl font-bold text-white">Not an admin</h1>
        <p className="mt-2 text-sm text-zinc-300">
          Signed in as {user.email}. To grant admin access, create a Firestore document at{" "}
          <code className="text-brand">admins/{user.uid}</code> (any content) in the Firebase console, then reload.
        </p>
        <button className={`${btnGhost} mt-4`} onClick={() => signOut(getAuth(getFirebaseApp()))}>
          Sign out
        </button>
      </div>
    );
  }
  return <Dashboard user={user} />;
}

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <form
      className={`${card} mx-auto mt-10 max-w-sm space-y-3`}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          const auth = getAuth(getFirebaseApp());
          await setPersistence(auth, browserSessionPersistence);
          await signInWithEmailAndPassword(auth, email, password);
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h1 className="text-xl font-bold text-white">Admin login</h1>
      <input className={input} type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <input className={input} type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      {error && <p className="text-sm text-red-400">{error}</p>}
      <button className={`${btn} w-full`} disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}

function Dashboard({ user }: { user: User }) {
  const [index, setIndex] = useState<SearchEntry[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [filter, setFilter] = useState("");

  const refresh = useCallback(async () => setIndex(await loadSearchIndex()), []);
  useEffect(() => {
    refresh();
  }, [refresh]);

  const visible = index.filter((e) => e.title.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-white">Admin panel</h1>
        <div className="flex items-center gap-3 text-sm text-zinc-400">
          {user.email}
          <button className={btnGhost} onClick={() => signOut(getAuth(getFirebaseApp()))}>
            Sign out
          </button>
        </div>
      </div>
      <p className="mt-1 text-xs text-zinc-500">
        Changes appear on the public site within ~10 minutes (page cache).
      </p>

      <MessagesPanel />

      <div className="mt-6 grid gap-6 lg:grid-cols-[280px_1fr]">
        <aside className={`${card} h-fit`}>
          <button className={`${btn} w-full`} onClick={() => setSelected("")}>
            + New title
          </button>
          <input className={`${input} mt-3`} placeholder="Filter…" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <ul className="mt-3 max-h-[60vh] space-y-1 overflow-y-auto text-sm">
            {visible.map((e) => (
              <li key={e.slug}>
                <button
                  onClick={() => setSelected(e.slug)}
                  className={`w-full rounded px-2 py-1.5 text-left hover:bg-white/5 ${selected === e.slug ? "bg-brand/15 text-brand" : "text-zinc-300"}`}
                >
                  {e.title} {e.year ? `(${e.year})` : ""}
                  <span className="ml-1 text-xs text-zinc-500">{e.type === "tv" ? "TV" : ""}</span>
                </button>
              </li>
            ))}
            {!visible.length && <li className="text-zinc-500">No titles yet.</li>}
          </ul>
        </aside>

        <div className="space-y-6">
          <TitleForm
            key={selected || "new"}
            slug={selected}
            onSaved={async (slug) => {
              await refresh();
              setSelected(slug);
            }}
            onDeleted={async () => {
              await refresh();
              setSelected("");
            }}
          />
          {selected && <SubtitlesPanel key={selected} slug={selected} />}
        </div>
      </div>
    </div>
  );
}

const TOPIC_LABELS: Record<ContactMessageItem["topic"], string> = {
  copyright: "Copyright / DMCA",
  request: "Request",
  fix: "Wrong subtitle",
  sponsor: "Advertising",
  other: "Other",
};

/** Messages sent with the public /contact form. Copyright notices are listed first. */
function MessagesPanel() {
  const [items, setItems] = useState<ContactMessageItem[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await listContactMessages());
      setError("");
    } catch (err) {
      setError(String((err as Error).message ?? err));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function remove(id: string) {
    if (!confirm("Delete this message?")) return;
    try {
      await deleteContactMessages([id]);
      await load();
    } catch (err) {
      setError(String((err as Error).message ?? err));
    }
  }

  const sorted = [...(items ?? [])].sort(
    (a, b) => Number(b.topic === "copyright") - Number(a.topic === "copyright") || b.createdAt - a.createdAt,
  );
  const copyright = sorted.filter((m) => m.topic === "copyright").length;

  return (
    <section className={`${card} mt-6`}>
      <button className="flex w-full items-center justify-between text-left" onClick={() => setOpen(!open)}>
        <h2 className="text-lg font-bold text-white">
          Contact messages ({items?.length ?? "…"})
          {copyright > 0 && <span className="ml-2 rounded bg-red-500/20 px-2 py-0.5 text-sm text-red-300">{copyright} copyright</span>}
        </h2>
        <span className="text-sm text-zinc-400">{open ? "Hide" : "Show"}</span>
      </button>
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
      {open && (
        <ul className="mt-4 space-y-3">
          {sorted.map((m) => (
            <li key={m.id} className="rounded-lg border border-white/5 bg-zinc-950 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                <span className={m.topic === "copyright" ? "font-semibold text-red-300" : "font-semibold text-brand"}>
                  {TOPIC_LABELS[m.topic] ?? m.topic}
                </span>
                <span>{new Date(m.createdAt).toLocaleString()}</span>
                {m.name && <span>{m.name}</span>}
                {m.email && (
                  <a className="text-brand hover:underline" href={`mailto:${m.email}`}>
                    {m.email}
                  </a>
                )}
                <button className="ml-auto text-zinc-500 hover:text-red-400" onClick={() => remove(m.id)}>
                  Delete
                </button>
              </div>
              {m.page && <p className="mt-1 break-all text-xs text-zinc-500">{m.page}</p>}
              <p className="mt-2 whitespace-pre-wrap text-zinc-200">{m.message}</p>
            </li>
          ))}
          {items && !items.length && <li className="text-zinc-500">No messages.</li>}
        </ul>
      )}
    </section>
  );
}

type FormState = {
  slug: string;
  type: TitleType;
  title: string;
  titleSi: string;
  year: string;
  language: string;
  genres: string;
  anime: boolean;
  adult: boolean;
  poster: string;
  backdrop: string;
  description: string;
  imdbId: string;
  imdbRating: string;
  runtime: string;
};

const EMPTY: FormState = {
  slug: "", type: "movie", title: "", titleSi: "", year: "", language: "english", genres: "",
  anime: false, adult: false, poster: "", backdrop: "", description: "", imdbId: "", imdbRating: "", runtime: "",
};

function TitleForm({
  slug,
  onSaved,
  onDeleted,
}: {
  slug: string;
  onSaved: (slug: string) => void;
  onDeleted: () => void;
}) {
  const [f, setF] = useState<FormState>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const isNew = !slug;

  useEffect(() => {
    if (!slug) return;
    loadTitle(slug).then((t) => {
      if (!t) return;
      setF({
        slug: t.slug, type: t.type, title: t.title, titleSi: t.titleSi ?? "", year: t.year ? String(t.year) : "",
        language: t.language, genres: (t.genres ?? []).join(", "), anime: (t.categories ?? []).includes("anime"),
        adult: !!t.adult, poster: t.poster ?? "", backdrop: t.backdrop ?? "", description: t.description ?? "",
        imdbId: t.imdbId ?? "", imdbRating: t.imdbRating ? String(t.imdbRating) : "", runtime: t.runtime ?? "",
      });
    });
  }, [slug]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const autoSlug = slugify(`${f.title} ${f.year}`);
  const finalSlug = isNew ? slugify(f.slug) || autoSlug : f.slug;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!finalSlug) return setMsg("Title is required.");
    setBusy(true);
    setMsg("");
    try {
      await saveTitle({
        slug: finalSlug,
        type: f.type,
        title: f.title.trim(),
        titleSi: f.titleSi.trim() || undefined,
        year: f.year ? Number(f.year) : undefined,
        language: f.language,
        genres: f.genres.split(",").map((g) => g.trim()).filter(Boolean),
        adult: f.adult,
        categories: buildCategories({ type: f.type, language: f.language, anime: f.anime, adult: f.adult }),
        poster: f.poster.trim() || undefined,
        backdrop: f.backdrop.trim() || undefined,
        description: f.description.trim(),
        imdbId: f.imdbId.trim() || undefined,
        imdbRating: f.imdbRating ? Number(f.imdbRating) : undefined,
        runtime: f.runtime.trim() || undefined,
      });
      setMsg("Saved ✓");
      onSaved(finalSlug);
    } catch (err) {
      setMsg(`Error: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className={card}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-white">{isNew ? "New title" : `Edit: ${f.title}`}</h2>
        {!isNew && (
          <a href={`/subtitle/${slug}`} target="_blank" className="text-sm text-brand hover:underline">
            View page ↗
          </a>
        )}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Type">
          <select className={input} value={f.type} onChange={(e) => set("type", e.target.value as TitleType)}>
            <option value="movie">Movie</option>
            <option value="tv">TV Series</option>
          </select>
        </Field>
        <Field label="Original language">
          <select className={input} value={f.language} onChange={(e) => set("language", e.target.value)}>
            {LANGUAGES.map((l) => (
              <option key={l.slug} value={l.slug}>{l.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Title (English) *">
          <input className={input} value={f.title} onChange={(e) => set("title", e.target.value)} required />
        </Field>
        <Field label="Year">
          <input className={input} type="number" min={1900} max={2100} value={f.year} onChange={(e) => set("year", e.target.value)} />
        </Field>
        <Field label="Title (Sinhala, optional)">
          <input className={input} value={f.titleSi} onChange={(e) => set("titleSi", e.target.value)} />
        </Field>
        <Field label={`URL slug ${isNew ? "(auto)" : "(fixed)"}`}>
          <input
            className={input}
            value={isNew ? f.slug : f.slug}
            placeholder={autoSlug}
            disabled={!isNew}
            onChange={(e) => set("slug", e.target.value)}
          />
        </Field>
        <Field label="Genres (comma separated)">
          <input className={input} value={f.genres} placeholder="Action, Drama" onChange={(e) => set("genres", e.target.value)} />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="IMDb ID">
            <input className={input} value={f.imdbId} placeholder="tt1375666" onChange={(e) => set("imdbId", e.target.value)} />
          </Field>
          <Field label="Rating">
            <input className={input} type="number" step="0.1" min={0} max={10} value={f.imdbRating} onChange={(e) => set("imdbRating", e.target.value)} />
          </Field>
          <Field label="Runtime">
            <input className={input} value={f.runtime} placeholder="2h 10m" onChange={(e) => set("runtime", e.target.value)} />
          </Field>
        </div>
        <Field label="Poster image URL">
          <input className={input} value={f.poster} placeholder="https://image.tmdb.org/t/p/w500/…" onChange={(e) => set("poster", e.target.value)} />
        </Field>
        <Field label="Backdrop image URL (optional)">
          <input className={input} value={f.backdrop} onChange={(e) => set("backdrop", e.target.value)} />
        </Field>
      </div>

      <Field label="Description (Sinhala)" className="mt-3">
        <textarea className={`${input} min-h-32 leading-7`} value={f.description} onChange={(e) => set("description", e.target.value)} />
      </Field>

      <div className="mt-3 flex flex-wrap gap-5 text-sm text-zinc-200">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={f.anime} onChange={(e) => set("anime", e.target.checked)} /> Anime
        </label>
        <label className="flex items-center gap-2 text-red-400">
          <input type="checkbox" checked={f.adult} onChange={(e) => set("adult", e.target.checked)} /> 18+ (adult)
        </label>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button className={btn} disabled={busy}>{busy ? "Saving…" : "Save title"}</button>
        {!isNew && (
          <button
            type="button"
            className="rounded-md border border-red-500/40 px-3 py-2 text-sm text-red-400 hover:bg-red-500/10"
            onClick={async () => {
              if (!confirm(`Delete "${f.title}" and ALL its subtitle files?`)) return;
              setBusy(true);
              try {
                await deleteTitle(slug);
                onDeleted();
              } catch (err) {
                setMsg(`Error: ${(err as Error).message}`);
                setBusy(false);
              }
            }}
          >
            Delete title
          </button>
        )}
        {msg && <span className="text-sm text-zinc-300">{msg}</span>}
      </div>
    </form>
  );
}

function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-medium text-zinc-400">{label}</span>
      {children}
    </label>
  );
}

type Row = UploadItem & { key: string };

function SubtitlesPanel({ slug }: { slug: string }) {
  const [subs, setSubs] = useState<Subtitle[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [translator, setTranslator] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const refresh = useCallback(async () => setSubs(await listSubtitles(slug)), [slug]);
  useEffect(() => {
    refresh();
  }, [refresh]);

  function addFiles(files: FileList | null) {
    if (!files) return;
    const next: Row[] = [];
    const rejected: string[] = [];
    for (const file of Array.from(files)) {
      if (file.size > MAX_FILE_BYTES) {
        rejected.push(file.name);
        continue;
      }
      const ep = parseEpisode(file.name);
      next.push({ key: `${file.name}-${file.size}-${Math.random()}`, file, ...ep, release: "", translator: "" });
    }
    setRows((r) => [...r, ...next]);
    setMsg(rejected.length ? `Skipped (larger than 900 KB): ${rejected.join(", ")}` : "");
  }

  const update = (key: string, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const num = (v: string) => (v === "" ? null : Number(v));

  return (
    <section className={card}>
      <h2 className="text-lg font-bold text-white">Subtitle files ({subs.length})</h2>

      <div className="mt-4 rounded-lg border border-dashed border-white/15 p-4">
        <p className="text-sm text-zinc-300">
          Upload Sinhala subtitle files (.srt, .vtt, .ass). For TV series, select all episode files at once — season and
          episode are detected from names like <code>Show.S01E05.srt</code>. Each episode is stored as a separate file.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <input
            type="file"
            multiple
            accept=".srt,.vtt,.ass,.ssa,.sub,.txt"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
            className="text-sm text-zinc-300 file:mr-3 file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-white"
          />
          <label className="block">
            <span className="mb-1 block text-xs text-zinc-400">Translator (applies to all)</span>
            <input className={input} value={translator} onChange={(e) => setTranslator(e.target.value)} />
          </label>
        </div>

        {rows.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs text-zinc-400">
                <tr>
                  <th className="py-1 pr-2">File</th>
                  <th className="w-20 pr-2">Season</th>
                  <th className="w-20 pr-2">Episode</th>
                  <th className="pr-2">Release (e.g. 1080p.WEB-DL)</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className="border-t border-white/5">
                    <td className="max-w-[220px] truncate py-2 pr-2 text-zinc-200" title={r.file.name}>
                      {r.file.name} <span className="text-xs text-zinc-500">{formatBytes(r.file.size)}</span>
                    </td>
                    <td className="pr-2">
                      <input className={input} type="number" min={0} value={r.season ?? ""} onChange={(e) => update(r.key, { season: num(e.target.value) })} />
                    </td>
                    <td className="pr-2">
                      <input className={input} type="number" min={0} value={r.episode ?? ""} onChange={(e) => update(r.key, { episode: num(e.target.value) })} />
                    </td>
                    <td className="pr-2">
                      <input className={input} value={r.release} onChange={(e) => update(r.key, { release: e.target.value })} />
                    </td>
                    <td>
                      <button className="text-red-400 hover:text-red-300" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button
              className={`${btn} mt-3`}
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setMsg("");
                try {
                  await uploadSubtitles(slug, rows.map((r) => ({ ...r, translator })));
                  setMsg(`Uploaded ${rows.length} file(s) ✓`);
                  setRows([]);
                  await refresh();
                } catch (err) {
                  setMsg(`Error: ${(err as Error).message}`);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Uploading…" : `Upload ${rows.length} file(s)`}
            </button>
          </div>
        )}
        {msg && <p className="mt-2 text-sm text-zinc-300">{msg}</p>}
      </div>

      <ul className="mt-4 divide-y divide-white/5 text-sm">
        {subs.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0 truncate text-zinc-200">
              {episodeCode(s.season, s.episode) && <b className="mr-2 text-brand">{episodeCode(s.season, s.episode)}</b>}
              {s.fileName}
              <span className="ml-2 text-xs text-zinc-500">
                {s.release} · {formatBytes(s.size)} · {s.downloads} downloads
              </span>
            </span>
            <button
              className="shrink-0 text-xs text-red-400 hover:underline"
              onClick={async () => {
                if (!confirm(`Delete ${s.fileName}?`)) return;
                await deleteSubtitle(s);
                await refresh();
              }}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
