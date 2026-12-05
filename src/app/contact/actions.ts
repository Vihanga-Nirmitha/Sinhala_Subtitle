"use server";

import { headers } from "next/headers";
import { isBot } from "@/lib/bots";
import { CONTACT_TOPICS, saveContactMessage, type ContactTopic } from "@/lib/server/contactMessages";

export type ContactState = { status: "idle" | "sent" | "error"; message?: string };

const clean = (v: FormDataEntryValue | null, max: number) => String(v ?? "").trim().slice(0, max);

export async function sendContactMessage(_prev: ContactState, form: FormData): Promise<ContactState> {
  // Honeypot: people never see this field, simple spam bots fill it in. Pretend it worked.
  if (clean(form.get("website"), 200)) return { status: "sent" };
  if (isBot((await headers()).get("user-agent"))) return { status: "sent" };

  const topic = clean(form.get("topic"), 20) as ContactTopic;
  const name = clean(form.get("name"), 100);
  const email = clean(form.get("email"), 200);
  const page = clean(form.get("page"), 500);
  const message = clean(form.get("message"), 5000);

  if (!(topic in CONTACT_TOPICS)) return { status: "error", message: "Please choose a topic. / මාතෘකාවක් තෝරන්න." };
  if (message.length < 10) return { status: "error", message: "Please write a longer message. / පණිවිඩය තව ටිකක් ලියන්න." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return { status: "error", message: "That email address doesn't look right. / ඊමේල් ලිපිනය වැරදියි." };
  if (topic === "copyright" && (!email || !page))
    return {
      status: "error",
      message: "Copyright notices need your email and the page address on our site so we can act on them and reply.",
    };
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_KEY)
    return { status: "error", message: "The contact form is not available right now. Please try again later." };

  try {
    await saveContactMessage({ topic, name, email, page, message, createdAt: Date.now() });
    return { status: "sent" };
  } catch (err) {
    console.error("[contact]", err);
    return { status: "error", message: "Sending failed. Please try again later. / යැවීම අසාර්ථකයි." };
  }
}
