"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./Logo";

const PAGES = [
  { href: "/", name: "Today", icon: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z" },
  { href: "/plan", name: "Plan", icon: "M6 5a2 2 0 1 0 0 .01M6 7v5a3 3 0 0 0 3 3h6a3 3 0 0 1 3 3M18 19a1 1 0 1 0 0 .01" },
  { href: "/progress", name: "Progress", icon: "M5 20v-6M12 20V9M19 20V4" },
  { href: "/settings", name: "Settings", icon: "M4 8h9M17 8h3M4 16h3M11 16h9M15 10.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM9 18.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="glass fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 rounded-[1.75rem] bg-(--glass-strong) md:inset-y-4 md:right-auto md:left-4 md:w-60 md:bg-(--glass) md:p-4">
      <p className="hidden items-center gap-3 px-2 pb-8 pt-3 text-lg font-extrabold tracking-tight md:flex"><Logo className="size-9" />DSA tracker</p>
      <ul className="flex justify-around md:flex-col md:gap-1">
        {PAGES.map((p) => {
          const here = path === p.href;
          return (
            <li key={p.href} className="flex-1 md:flex-none">
              <Link href={p.href} aria-current={here ? "page" : undefined}
                className={`flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-semibold md:min-h-12 md:flex-row md:justify-start md:gap-3 md:rounded-full md:px-4 md:text-base ${here ? "text-ink md:bg-ink md:text-surface" : "text-muted hover:text-ink md:hover:bg-mark-soft"}`}>
                <span className={`flex h-7 w-14 items-center justify-center rounded-full md:h-auto md:w-auto ${here ? "bg-ink text-surface md:bg-transparent" : ""}`}>
                  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={p.icon} /></svg>
                </span>
                {p.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
