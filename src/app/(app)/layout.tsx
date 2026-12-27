import { Nav } from "@/components/Nav";
import { RefreshOnReturn } from "@/components/RefreshOnReturn";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  return (
    <div className="md:pl-64">
      <RefreshOnReturn />
      <Nav />
      <main className="mx-auto max-w-6xl px-4 pb-32 pt-6 sm:px-6 md:pb-16 lg:px-10 lg:pt-10">{children}</main>
    </div>
  );
}
