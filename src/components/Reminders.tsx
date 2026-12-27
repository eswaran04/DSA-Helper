"use client";

import { useEffect, useState } from "react";
import { removeSubscription, saveSubscription, sendTest } from "@/app/actions";
import { plural } from "@/lib/format";
import { useRun } from "./hooks";

type Status = "checking" | "unsupported" | "install" | "blocked" | "off" | "on";

function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const raw = atob((key + "=".repeat((4 - (key.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function readStatus(): Promise<Status> {
  const installed = matchMedia("(display-mode: standalone)").matches;
  // iPads report themselves as Macs, so touch support tells them apart.
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  if (apple && !installed) return "install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  return (await reg.pushManager.getSubscription()) ? "on" : "off";
}

export function Reminders({ publicKey, devices }: { publicKey: string | null; devices: number }) {
  const { pending, error, run } = useRun();
  const [status, setStatus] = useState<Status>("checking");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    readStatus().catch((): Status => "unsupported").then((s) => { if (live) setStatus(s); });
    return () => { live = false; };
  }, []);

  const turnOn = async () => {
    setMessage(null);
    // Asked straight from the tap, which iPhone requires.
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return setStatus(permission === "denied" ? "blocked" : "off");
    run(async () => {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey!) });
      await saveSubscription(JSON.parse(JSON.stringify(sub)));
      setStatus("on");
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
    setStatus("off");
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
          ) : status === "off" ? <button className="btn btn-main" disabled={pending} onClick={turnOn}>Turn on for this device</button>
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
      {devices > 0 && <p className="mt-3 text-sm text-muted">On for {plural(devices, "device")}.</p>}
    </section>
  );
}
