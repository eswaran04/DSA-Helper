"use client";

import { logout, setBlocked, setSignups } from "@/app/actions";
import { useRun } from "./hooks";
import { browserEndpoint } from "./Reminders";

export function LogoutButton() {
  const { pending, error, run } = useRun();
  return (
    <div>
      <button className="btn btn-quiet" disabled={pending} onClick={() => run(async () => logout(await browserEndpoint().catch(() => null)))}>Log out</button>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}

export interface Person {
  id: number;
  name: string;
  email: string;
  joined: string;
  isOwner: boolean;
  blocked: boolean;
}

export function People({ open, people }: { open: boolean; people: Person[] }) {
  const { pending, error, run } = useRun();
  return (
    <section className="card">
      <h2 className="text-lg font-semibold">People</h2>
      <label className="mt-3 flex min-h-11 cursor-pointer items-center justify-between gap-4">
        <span>
          <span className="font-medium">Allow new sign-ups</span>
          <span className="block text-sm text-muted">{open ? "Anyone with the link and a Google account can join." : "Only people listed here can log in."}</span>
        </span>
        <input type="checkbox" role="switch" checked={open} disabled={pending} onChange={(e) => { const next = e.target.checked; run(() => setSignups(next)); }}
          className="relative h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full bg-muted transition-colors before:absolute before:left-1 before:top-1 before:size-5 before:rounded-full before:bg-surface before:transition-transform checked:bg-pine checked:before:translate-x-5" />
      </label>
      <ul className="mt-3 divide-y divide-line border-t border-line">
        {people.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0">
              <span className="block font-medium break-words">{p.name}{p.isOwner && <span className="text-muted"> (owner)</span>}</span>
              <span className="block text-sm text-muted break-all">{p.email}</span>
              <span className="block text-sm text-muted">{p.blocked ? "Blocked" : `Joined ${p.joined}`}</span>
            </span>
            {!p.isOwner && (
              <button className="btn-text shrink-0" disabled={pending} aria-label={`${p.blocked ? "Unblock" : "Block"} ${p.name}`}
                onClick={() => (p.blocked || confirm(`Block ${p.name}? They are logged out now and cannot come back until you unblock them. Their data is kept.`)) && run(() => setBlocked(p.id, !p.blocked))}>
                {p.blocked ? "Unblock" : "Block"}
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </section>
  );
}
