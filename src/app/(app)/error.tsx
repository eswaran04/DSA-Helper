"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card mt-6">
      <h1 className="text-xl font-semibold">This page did not load</h1>
      <p className="mt-2 text-muted">Your progress is safe. Check your connection, then try again.</p>
      <button className="btn btn-main mt-4" onClick={reset}>Try again</button>
    </div>
  );
}
