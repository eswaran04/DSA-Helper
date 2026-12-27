import { Nav } from "@/components/Nav";
import { RefreshOnReturn } from "@/components/RefreshOnReturn";
import { requireLogin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireLogin();
  return (
    <div className="mx-auto max-w-3xl px-4 pb-28 pt-4 sm:pb-12 sm:pt-6">
      <RefreshOnReturn />
      <Nav />
      <main>{children}</main>
    </div>
  );
}
