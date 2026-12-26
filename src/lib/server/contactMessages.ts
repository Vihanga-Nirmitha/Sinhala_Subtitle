// Messages sent with the /contact form (copyright notices, requests, corrections).
// Stored in Firestore `contactMessages/{id}`: written and read only by the server (Admin SDK);
// the rules deny every browser read/write. Read them on /admin.
import { adminDb } from "./admin";

export const CONTACT_TOPICS = {
  copyright: "Copyright / DMCA",
  request: "Subtitle request",
  fix: "Wrong or bad subtitle",
  sponsor: "Advertising / sponsorship",
  other: "Other",
} as const;
export type ContactTopic = keyof typeof CONTACT_TOPICS;

export interface ContactMessage {
  topic: ContactTopic;
  name: string;
  email: string;
  page: string;
  message: string;
  createdAt: number;
}

export const CONTACT_COLLECTION = "contactMessages";

export async function saveContactMessage(msg: ContactMessage) {
  await adminDb().collection(CONTACT_COLLECTION).add(msg);
}
