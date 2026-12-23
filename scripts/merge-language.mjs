// Moves every title from one language category to another in the live Firestore:
// titles/{slug}.language and .categories, and the meta/searchIndex entries. Nothing else changes.
//
//   node --env-file=.env.local scripts/merge-language.mjs spanish other           (dry run: lists titles)
//   node --env-file=.env.local scripts/merge-language.mjs spanish other --apply   (writes)
//
// The public pages pick up the change on the next deploy (or when their cache expires).
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const [from, to] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const apply = process.argv.includes("--apply");
if (!from || !to || !/^[a-z-]+$/.test(from) || !/^[a-z-]+$/.test(to)) {
  console.error("usage: node --env-file=.env.local scripts/merge-language.mjs <from> <to> [--apply]");
  process.exit(1);
}

const raw = process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim();
if (!raw) {
  console.error("FIREBASE_SERVICE_ACCOUNT_KEY is not set (run with --env-file=.env.local)");
  process.exit(1);
}
initializeApp({ credential: cert(JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"))) });
const db = getFirestore();

const snap = await db.collection("titles").where("language", "==", from).get();
console.log(`${snap.size} title(s) with language "${from}"${apply ? "" : " (dry run)"}:`);
for (const d of snap.docs) console.log(`  ${d.id}  ${d.data().title}`);

if (apply && snap.size) {
  const now = Date.now();
  const batch = db.batch();
  for (const d of snap.docs) {
    const cats = (d.data().categories ?? []).map((c) => (c === from ? to : c));
    batch.update(d.ref, { language: to, categories: [...new Set(cats)], updatedAt: now });
  }
  await batch.commit();

  const indexRef = db.doc("meta/searchIndex");
  const changed = await db.runTransaction(async (tx) => {
    const items = (await tx.get(indexRef)).data()?.items ?? [];
    let n = 0;
    const next = items.map((e) => (e.language === from ? (n++, { ...e, language: to }) : e));
    if (n) tx.update(indexRef, { items: next });
    return n;
  });
  console.log(`updated ${snap.size} title(s) and ${changed} search entr${changed === 1 ? "y" : "ies"}`);
}
