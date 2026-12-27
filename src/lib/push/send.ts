import { sendNotification } from "web-push";

export interface Subscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}
export type SendResult = "sent" | "gone" | "failed";
export type Send = (s: Subscription, payload: string) => Promise<SendResult>;

export const vapidPublicKey = () => process.env.VAPID_PUBLIC_KEY ?? null;

export const sendPush: Send = async (s, payload) => {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  // Push services want a contact. The site address avoids sharing an email.
  const subject = process.env.VAPID_SUBJECT ?? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "example.com"}`;
  if (!publicKey || !privateKey) throw new Error("VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must be set.");
  try {
    await sendNotification(
      { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
      payload,
      { vapidDetails: { subject, publicKey, privateKey }, TTL: 3 * 3600, timeout: 10_000 },
    );
    return "sent";
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return "gone";
    console.error("Push failed", status ?? (e as Error).message);
    return "failed";
  }
};
