// Messages from the /contact form (see src/lib/server/contactMessages.ts), for the /admin page.
// Auth: the signed-in admin's Firebase ID token, or the ADMIN_API_KEY (scripts):
//   Authorization: Bearer <token or key>
//
//   GET    /api/admin/contact-messages              -> { items: [{ id, topic, name, email, page, message, createdAt }] }
//   DELETE /api/admin/contact-messages  { ids: ["..."] }
import { adminDb, handle, HttpError, json, requireAdmin, requireSignedInAdmin } from "@/lib/server/admin";
import { CONTACT_COLLECTION } from "@/lib/server/contactMessages";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const isId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9]{10,40}$/.test(v);

async function auth(req: Request) {
  try {
    requireAdmin(req);
  } catch {
    await requireSignedInAdmin(req);
  }
}

export const GET = handle(async (req: Request) => {
  await auth(req);
  const snap = await adminDb().collection(CONTACT_COLLECTION).orderBy("createdAt", "desc").limit(500).get();
  return json({ items: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
});

export const DELETE = handle(async (req: Request) => {
  await auth(req);
  let ids: unknown;
  try {
    ids = (await req.json()).ids;
  } catch {
    throw new HttpError(400, "Body must be JSON");
  }
  if (!Array.isArray(ids) || ids.length > 500 || !ids.every(isId)) throw new HttpError(400, '"ids" must be an array of ids (max 500)');
  const batch = adminDb().batch();
  for (const id of ids) batch.delete(adminDb().collection(CONTACT_COLLECTION).doc(id));
  await batch.commit();
  return json({ ok: true, deleted: ids.length });
});
