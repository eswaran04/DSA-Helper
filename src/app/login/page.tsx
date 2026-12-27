import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { PROBLEMS, type Problem } from "@/lib/auth/trip";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ problem?: string }> }) {
  if (await currentUser()) redirect("/");
  const { problem } = await searchParams;
  const message = problem && Object.hasOwn(PROBLEMS, problem) ? PROBLEMS[problem as Problem] : null;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4">
      <h1 className="text-3xl font-semibold">DSA tracker</h1>
      <p className="mt-1 text-muted">One hour a day. Ten minutes counts.</p>
      <div className="card mt-6">
        {message && <p role="alert" className="mb-4 text-sm text-danger">{message}</p>}
        {/* A plain link, because this leaves the app for Google. */}
        <a href="/api/auth/google" className="btn btn-quiet w-full">
          <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
            <path fill="#FBBC05" d="M10.53 28.59a14.5 14.5 0 0 1 0-9.18l-7.98-6.19a24 24 0 0 0 0 21.56l7.98-6.19z" />
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
          </svg>
          Continue with Google
        </a>
      </div>
    </main>
  );
}
