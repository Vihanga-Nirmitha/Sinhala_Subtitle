// One-off: adds the "episodes" list ("s01e03" -> newest upload time) to every TV series in
// meta/searchIndex, so the sitemap needs one read instead of reading every subtitle document.
// New uploads keep the list up to date by themselves; run this only after a manual database edit.
//
//   node scripts/backfill-episodes.mjs [--dry-run]
//
// Needs FIREBASE_SERVICE_ACCOUNT_KEY in .env.local (JSON or base64 JSON).

import { readFileSync } from "node:fs";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const env = {};
for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const raw = (env.FIREBASE_SERVICE_ACCOUNT_KEY ?? "").trim();
if (!raw) {
  console.error("FIREBASE_SERVICE_ACCOUNT_KEY is not set in .env.local");
  process.exit(1);
}
const account = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
const db = getFirestore(initializeApp({ credential: cert(account) }));
const DRY = process.argv.includes("--dry-run");
const pad2 = (n) => String(n).padStart(2, "0");

const ref = db.doc("meta/searchIndex");
const items = (await ref.get()).data()?.items ?? [];
const lists = new Map();
let reads = 1;
for (const e of items.filter((i) => i.type === "tv")) {
  const snap = await db.collection("subtitles").where("titleSlug", "==", e.slug).get();
  reads += snap.size;
  const eps = {};
  for (const d of snap.docs) {
    const { season, episode, createdAt } = d.data();
    if (season == null || episode == null) continue;
    const key = `s${pad2(season)}e${pad2(episode)}`;
    eps[key] = Math.max(eps[key] ?? 0, createdAt ?? 0);
  }
  lists.set(e.slug, eps);
  console.log(`  ${e.slug}: ${Object.keys(eps).length} episode(s)`);
}

if (DRY) {
  console.log(`Dry run: ${lists.size} series, ${reads} reads; nothing written.`);
  process.exit(0);
}
// Write inside a transaction so an upload happening at the same moment isn't lost.
await db.runTransaction(async (tx) => {
  const cur = (await tx.get(ref)).data()?.items ?? [];
  tx.set(ref, {
    items: cur.map((i) => {
      const eps = lists.get(i.slug);
      if (!eps || !Object.keys(eps).length) return i;
      return { ...i, episodes: { ...eps, ...(i.episodes ?? {}) } };
    }),
  });
});
console.log(`Done: episode lists saved for ${lists.size} series (${reads} reads, 1 write).`);
process.exit(0);
