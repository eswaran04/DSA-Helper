"use client";

import { useEffect, useState } from "react";
import { removeSubscription, saveSubscription, sendTest } from "@/app/actions";
import { plural } from "@/lib/format";
import { useRun } from "./hooks";

type Status = "checking" | "unsupported" | "install" | "blocked" | "ready";

function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const raw = atob((key + "=".repeat((4 - (key.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** This browser's own push address, if it has one. */
export async function browserEndpoint(): Promise<string | null> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription())?.endpoint ?? null;
}

async function readStatus(): Promise<Status> {
  const installed = matchMedia("(display-mode: standalone)").matches;
  // iPads report themselves as Macs, so touch support tells them apart.
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  if (apple && !installed) return "install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  return "ready";
}

export function Reminders({ publicKey, endpoints }: { publicKey: string | null; endpoints: string[] }) {
  const { pending, error, run } = useRun();
  const [status, setStatus] = useState<Status>("checking");
  const [here, setHere] = useState<string | null>(null);
  // On only when the server holds this browser for this person, since browsers can be shared.
  const on = here !== null && endpoints.includes(here);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    readStatus().catch((): Status => "unsupported").then(async (s) => {
      const endpoint = s === "ready" ? await browserEndpoint() : null;
      if (!live) return;
      setHere(endpoint);
      setStatus(s);
    });
    return () => { live = false; };
  }, []);

  const turnOn = async () => {
    setMessage(null);
    // Asked straight from the tap, which iPhone requires.
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return setStatus(permission === "denied" ? "blocked" : "ready");
    run(async () => {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey!) });
      if (!(await saveSubscription(JSON.parse(JSON.stringify(sub))))) {
        await sub.unsubscribe();
        return setMessage("Reminders do not work with this browser yet. Try Chrome, Edge, Firefox or Safari.");
      }
      setHere(sub.endpoint);
    });
  };

  const turnOff = () => run(async () => {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await removeSubscription(sub.endpoint);
      await sub.unsubscribe();
    }
    setMessage(null);
    setHere(null);
  });

  return (
    <section className="card">
      <h2 className="text-lg font-semibold">Reminders</h2>
      <p className="mt-1 text-sm text-muted">Around 7 am: pick your time. About 15 minutes before that time: a nudge. Around 9 pm: a warning, only if today is still open. Once today counts, it stays quiet.</p>
      <div className="mt-4">
        {!publicKey ? <p>Reminders need the VAPID keys to be set on the server.</p>
          : status === "checking" ? <p className="text-muted">Checking this device…</p>
          : status === "unsupported" ? <p>This browser cannot show push reminders. Try Chrome, Edge, Firefox or Safari.</p>
          : status === "blocked" ? <p>Notifications are blocked for this site. Allow them in your browser or phone settings, then reload.</p>
          : status === "install" ? (
            <div>
              <p>On iPhone and iPad, add the app to your home screen first:</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                <li>Open this page in Safari.</li>
                <li>Tap Share, then Add to Home Screen.</li>
                <li>Open the app from its new icon and come back here.</li>
              </ol>
            </div>
          ) : !on ? <button className="btn btn-main" disabled={pending} onClick={turnOn}>Turn on for this device</button>
          : (
            <div className="flex flex-wrap items-center gap-3">
              <button className="btn btn-quiet" disabled={pending} onClick={() => run(async () => {
                const n = await sendTest();
                setMessage(n > 0 ? `Sent to ${plural(n, "device")}.` : "Nothing was sent. Turn reminders off and on again.");
              })}>Send a test</button>
              <button className="btn-text" disabled={pending} onClick={turnOff}>Turn off for this device</button>
            </div>
          )}
      </div>
      {message && <p role="status" className="mt-3 text-sm">{message}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      {endpoints.length > 0 && <p className="mt-3 text-sm text-muted">On for {plural(endpoints.length, "device")}.</p>}
    </section>
  );
}
