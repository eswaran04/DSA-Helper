import { LogoutButton, People } from "@/components/Account";
import { Reminders } from "@/components/Reminders";
import { StartDate } from "@/components/StartDate";
import { listPeople, signupsOpen } from "@/db/accounts";
import { listSubscriptions } from "@/db/store";
import { getOverview } from "@/lib/data";
import { shortDate } from "@/lib/format";
import { studyDate } from "@/lib/game/studyDay";
import { vapidPublicKey } from "@/lib/push/send";

export default async function SettingsPage() {
  const { db, user, o } = await getOverview();
  const [subs, admin] = await Promise.all([
    listSubscriptions(db, user.id),
    user.isOwner ? Promise.all([signupsOpen(db), listPeople(db)]) : null,
  ]);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <section className="card flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold break-words">{user.name ?? "Your account"}</h2>
          <p className="text-sm text-muted break-all">{user.email}</p>
        </div>
        <LogoutButton />
      </section>
      <Reminders publicKey={vapidPublicKey()} endpoints={subs.map((s) => s.endpoint)} />
      <StartDate value={o.startDate} />
      <section className="card">
        <h2 className="text-lg font-semibold">Your data</h2>
        <p className="mt-1 text-sm text-muted">Download your plan, results and study time as one JSON file.</p>
        <a href="/api/export" download className="btn btn-quiet mt-3">Download a backup</a>
      </section>
      {admin && (
        <People open={admin[0]} people={admin[1].map((p) => ({
          id: p.id, name: p.name ?? p.email ?? "No name", email: p.email ?? "", joined: shortDate(studyDate(p.createdAt)),
          isOwner: p.isOwner, blocked: p.blockedAt !== null,
        }))} />
      )}
    </div>
  );
}
