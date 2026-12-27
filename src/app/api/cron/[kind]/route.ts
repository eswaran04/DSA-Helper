import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/db";
import { PUSH_KINDS, type PushKind } from "@/lib/push/decide";
import { runPushForAll } from "@/lib/push/run";
import { sendPush } from "@/lib/push/send";

export const maxDuration = 60;

function allowed(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request, { params }: { params: Promise<{ kind: string }> }) {
  if (!allowed(request)) return new Response("Unauthorized", { status: 401 });
  const { kind } = await params;
  if (!PUSH_KINDS.includes(kind as PushKind)) return new Response("Not found", { status: 404 });
  return Response.json(await runPushForAll(await getDb(), kind as PushKind, sendPush));
}
