// POST /api/admin/revalidate  {"slug": "<title slug>"}  - rebuild the public pages of one title.
// Called by the /admin page after it saves or deletes something (it writes to Firestore directly,
// so it can't rebuild pages itself). Public pages have no timed refresh: they change only on
// uploads and edits. Auth: Authorization: Bearer <Firebase ID token of an admin>.
import { revalidatePath } from "next/cache";
import { handle, HttpError, isValidSlug, json, requireSignedInAdmin } from "@/lib/server/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = handle(async (req: Request) => {
  await requireSignedInAdmin(req);
  let slug = "";
  try {
    slug = String((await req.json())?.slug ?? "");
  } catch {
    throw new HttpError(400, "Body must be JSON");
  }
  if (!isValidSlug(slug)) throw new HttpError(400, "Invalid slug");

  revalidatePath("/");
  revalidatePath(`/subtitle/${slug}`, "layout");
  revalidatePath("/category/[category]", "page");
  revalidatePath("/sitemap.xml");
  return json({ status: "revalidated", slug });
});
