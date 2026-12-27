import { logout } from "@/app/actions";
import { Reminders } from "@/components/Reminders";
import { StartDate } from "@/components/StartDate";
import { listSubscriptions } from "@/db/store";
import { getOverview } from "@/lib/data";
import { vapidPublicKey } from "@/lib/push/send";

export default async function SettingsPage() {
  const { db, o } = await getOverview();
  const devices = (await listSubscriptions(db)).length;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <Reminders publicKey={vapidPublicKey()} devices={devices} />
      <StartDate value={o.startDate} />
      <section className="card">
        <h2 className="text-lg font-semibold">Your data</h2>
        <p className="mt-1 text-sm text-muted">Download your plan, results and study time as one JSON file.</p>
        <a href="/api/export" download className="btn btn-quiet mt-3">Download a backup</a>
      </section>
      <form action={logout}><button className="btn-text">Log out on this device</button></form>
    </div>
  );
}
