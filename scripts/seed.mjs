// Adds starter films/series to Firestore.
// Usage (PowerShell):
//   $env:ADMIN_EMAIL="you@example.com"; $env:ADMIN_PASSWORD="your-password"; npm run seed
// The admin account must already exist and have an admins/{uid} document (see README).
// Safe to run again: existing titles are skipped.

import { readFileSync } from "node:fs";
import { initializeApp } from "firebase/app";
import { getAuth, signInWithEmailAndPassword } from "firebase/auth";
import { collection, doc, getDoc, getFirestore, runTransaction, writeBatch } from "firebase/firestore";

// --- load .env.local -------------------------------------------------------
const env = {};
for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const config = {
  apiKey: env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: env.NEXT_PUBLIC_FIREBASE_APP_ID,
};
if (!config.apiKey || !config.projectId) {
  console.error("Fill in the Firebase values in .env.local first.");
  process.exit(1);
}
const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;
if (!email || !password) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD, e.g.\n  $env:ADMIN_EMAIL="you@example.com"; $env:ADMIN_PASSWORD="..."; npm run seed');
  process.exit(1);
}

// --- starter data -----------------------------------------------------------
// Posters are left empty: add a poster URL for each title in /admin (e.g. from themoviedb.org).
const TITLES = [
  { slug: "inception-2010", type: "movie", title: "Inception", year: 2010, language: "english", genres: ["Action", "Sci-Fi"], imdbId: "tt1375666", imdbRating: 8.8, runtime: "2h 28m",
    description: "සිහින තුළට ඇතුළු වී රහස් සොරකම් කරන දක්ෂ හොරෙකු වන ඩොම් කොබ්ට, කෙනෙකුගේ මනසේ අදහසක් රෝපණය කිරීමේ අපහසුම මෙහෙයුම භාර දෙනු ලබයි." },
  { slug: "interstellar-2014", type: "movie", title: "Interstellar", year: 2014, language: "english", genres: ["Adventure", "Drama", "Sci-Fi"], imdbId: "tt0816692", imdbRating: 8.7, runtime: "2h 49m",
    description: "මිහිතලය විනාශයේ අද්දර සිටින අනාගතයක, මනුෂ්‍ය වර්ගයා සඳහා නව නිවහනක් සොයා ගගනගාමී කණ්ඩායමක් අභ්‍යවකාශයේ ගැඹුරට ගමන් කරයි." },
  { slug: "oppenheimer-2023", type: "movie", title: "Oppenheimer", year: 2023, language: "english", genres: ["Biography", "Drama", "History"], imdbId: "tt15398776", imdbRating: 8.3, runtime: "3h 00m",
    description: "පරමාණු බෝම්බයේ පියා ලෙස හැඳින්වෙන ජේ. රොබට් ඕපන්හයිමර්ගේ ජීවිතය සහ මෑන්හැටන් ව්‍යාපෘතිය පිළිබඳ කතාව." },
  { slug: "3-idiots-2009", type: "movie", title: "3 Idiots", year: 2009, language: "hindi", genres: ["Comedy", "Drama"], imdbId: "tt1187043", imdbRating: 8.4, runtime: "2h 50m",
    description: "ඉංජිනේරු විද්‍යාලයක මිතුරන් තිදෙනෙකුගේ විනෝදජනක මෙන්ම හදවත ස්පර්ශ කරන කතාවක්." },
  { slug: "jawan-2023", type: "movie", title: "Jawan", year: 2023, language: "hindi", genres: ["Action", "Thriller"], imdbId: "tt15354916", imdbRating: 7.0, runtime: "2h 49m",
    description: "සමාජයේ අසාධාරණයට එරෙහිව නැගී සිටින මිනිසෙකුගේ ක්‍රියාදාම කතාවක්." },
  { slug: "leo-2023", type: "movie", title: "Leo", year: 2023, language: "tamil", genres: ["Action", "Crime"], imdbRating: 7.2, runtime: "2h 44m",
    description: "කඳුකර නගරයක සාමකාමීව ජීවත් වන කෝපි කඩ හිමියෙකුගේ අතීතය ඔහු පසුපස හඹා එයි." },
  { slug: "rrr-2022", type: "movie", title: "RRR", year: 2022, language: "telugu", genres: ["Action", "Drama"], imdbId: "tt8178634", imdbRating: 7.8, runtime: "3h 07m",
    description: "1920 ගණන්වල බ්‍රිතාන්‍ය පාලනයට එරෙහිව සටන් කළ විප්ලවවාදීන් දෙදෙනෙකුගේ මිත්‍රත්වය පිළිබඳ මහා පරිමාණ ක්‍රියාදාම චිත්‍රපටයක්." },
  { slug: "breaking-bad-2008", type: "tv", title: "Breaking Bad", year: 2008, language: "english", genres: ["Crime", "Drama"], imdbId: "tt0903747", imdbRating: 9.5, episodes: 7,
    description: "පිළිකා රෝගයට ගොදුරු වූ රසායන විද්‍යා ගුරුවරයෙකු තම පවුලේ අනාගතය වෙනුවෙන් මත්ද්‍රව්‍ය නිෂ්පාදනයට යොමු වෙයි." },
  { slug: "squid-game-2021", type: "tv", title: "Squid Game", year: 2021, language: "korean", genres: ["Drama", "Thriller"], imdbId: "tt10919420", imdbRating: 8.0, episodes: 9,
    description: "ණය බරින් පීඩිත සිය ගණනක් දෙනා විශාල මුදල් ත්‍යාගයක් සඳහා මාරාන්තික ළමා ක්‍රීඩා තරඟයකට සහභාගී වෙති." },
];

// Placeholder subtitle text - replace these files with your real translations in /admin.
const PLACEHOLDER_SRT = `1
00:00:01,000 --> 00:00:04,000
මෙය නියැදි සිංහල උපසිරැසි ගොනුවකි.

2
00:00:04,500 --> 00:00:08,000
සැබෑ පරිවර්තනය ඉක්මනින් එක් කෙරේ.
`;

function categories(t) {
  return [t.type === "tv" ? "tv-series" : "movies", t.language];
}

function subtitleFiles(t) {
  const base = t.title.replace(/[^A-Za-z0-9]+/g, ".");
  if (t.type === "tv") {
    return Array.from({ length: t.episodes }, (_, i) => ({
      season: 1, episode: i + 1, release: "720p.WEB-DL",
      fileName: `${base}.S01E${String(i + 1).padStart(2, "0")}.Sinhala.srt`,
    }));
  }
  return [{ season: null, episode: null, release: "1080p.BluRay", fileName: `${base}.${t.year}.1080p.BluRay.Sinhala.srt` }];
}

// --- run --------------------------------------------------------------------
const app = initializeApp(config);
const db = getFirestore(app);
const { user } = await signInWithEmailAndPassword(getAuth(app), email, password);
if (!(await getDoc(doc(db, "admins", user.uid))).exists()) {
  console.error(`Signed in, but this user is not an admin.\nCreate a Firestore document admins/${user.uid} and run again.`);
  process.exit(1);
}

const added = [];
let now = Date.now();
for (const t of TITLES) {
  const ref = doc(db, "titles", t.slug);
  if ((await getDoc(ref)).exists()) {
    console.log(`skip   ${t.slug} (already exists)`);
    continue;
  }
  now -= 60_000; // keep a stable "latest" order
  const files = subtitleFiles(t);
  const { episodes, slug, ...fields } = t;
  const batch = writeBatch(db);
  batch.set(ref, {
    ...fields, adult: false, categories: categories(t),
    downloads: 0, subtitleCount: files.length, createdAt: now, updatedAt: now,
  });
  for (const f of files) {
    const id = doc(collection(db, "subtitles")).id;
    batch.set(doc(db, "subtitles", id), {
      titleSlug: slug, ...f, translator: "Sample", size: Buffer.byteLength(PLACEHOLDER_SRT), downloads: 0, createdAt: now,
    });
    batch.set(doc(db, "subtitleContents", id), { titleSlug: slug, content: PLACEHOLDER_SRT });
  }
  await batch.commit();
  added.push({ slug, title: t.title, year: t.year, type: t.type, language: t.language, adult: false, updatedAt: now });
  console.log(`added  ${slug} (${files.length} file${files.length > 1 ? "s" : ""})`);
}

if (added.length) {
  const idx = doc(db, "meta", "searchIndex");
  await runTransaction(db, async (tx) => {
    const items = (await tx.get(idx)).data()?.items ?? [];
    const slugs = new Set(added.map((a) => a.slug));
    tx.set(idx, { items: [...added, ...items.filter((i) => !slugs.has(i.slug))] });
  });
}
console.log(`\nDone. ${added.length} title(s) added.`);
process.exit(0);
