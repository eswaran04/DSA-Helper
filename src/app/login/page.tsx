import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { PROBLEMS, type Problem } from "@/lib/auth/trip";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ problem?: string }> }) {
  if (await currentUser()) redirect("/");
  const { problem } = await searchParams;
  const message = problem && Object.hasOwn(PROBLEMS, problem) ? PROBLEMS[problem as Problem] : null;
  return (
    <main className="relative flex min-h-dvh items-end justify-center overflow-hidden bg-[#0d0f16] p-4 pb-8 sm:items-center">
      <div className="absolute inset-0" aria-hidden="true">
        <svg viewBox="0 0 600 600" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full">
          <g fill="none" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round">
            <path d="M-20 150H150c60 0 60 0 100 45l70 80c30 35 60 45 100 45h220" stroke="#4d84ff" />
            <path d="M-20 420h120c50 0 70-20 100-50l70-70c25-25 50-35 90-35h110c40 0 60-20 80-45l90-110" stroke="#ff7a3d" />
            <path d="M190-20v140c0 60 20 90 60 130l80 85c40 45 50 80 50 130v160" stroke="#1fae7c" />
            <path d="M-20 520h210c60 0 90-20 130-60l90-90c30-30 60-40 100-40h120" stroke="#a78bfa" />
            <path d="M440-20v170c0 50-10 80-40 115l-90 100c-30 35-40 60-40 110v150" stroke="#f065a9" />
          </g>
          <g fill="#0d0f16" stroke="#fff" strokeWidth="7">{[[110, 150], [190, 90], [440, 90], [235, 335], [314, 269], [400, 265], [333, 338], [376, 404], [270, 500], [150, 520], [380, 520]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="13" />)}</g>
        </svg>
      </div>
      <div className="glass night on-fill relative w-full max-w-lg rounded-[2rem] p-7 sm:p-10">
      <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">One hour a day gets you there</h1>
      <p className="mt-3 text-lg text-muted">Your prep plan, one stop at a time. Ten minutes still counts.</p>
      <div className="mt-8">
        {message && <p role="alert" className="mb-4 text-sm text-danger">{message}</p>}
        {/* A plain link, because this leaves the app for Google. */}
        <a href="/api/auth/google" className="btn btn-white min-h-13 w-full text-lg">
          <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
            <path fill="#FBBC05" d="M10.53 28.59a14.5 14.5 0 0 1 0-9.18l-7.98-6.19a24 24 0 0 0 0 21.56l7.98-6.19z" />
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
          </svg>
          Continue with Google
        </a>
      </div>
      </div>
    </main>
  );
}
