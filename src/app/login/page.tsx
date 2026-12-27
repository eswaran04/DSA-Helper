import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import { isLoggedIn } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await isLoggedIn()) redirect("/");
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4">
      <h1 className="text-3xl font-semibold">DSA tracker</h1>
      <p className="mt-1 text-muted">One hour a day. Ten minutes counts.</p>
      <LoginForm />
    </main>
  );
}
