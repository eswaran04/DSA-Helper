"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [
  { href: "/", name: "Today", icon: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z" },
  { href: "/progress", name: "Progress", icon: "M5 20v-6M12 20V9M19 20V4" },
  { href: "/plan", name: "Plan", icon: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" },
  { href: "/settings", name: "Settings", icon: "M4 8h9M17 8h3M4 16h3M11 16h9M15 10.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM9 18.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] sm:static sm:mb-6 sm:border-0 sm:bg-transparent">
      <ul className="mx-auto flex max-w-3xl justify-around sm:justify-start sm:gap-1">
        {PAGES.map((p) => {
          const here = path === p.href;
          return (
            <li key={p.href} className="flex-1 sm:flex-none">
              <Link
                href={p.href}
                aria-current={here ? "page" : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs sm:min-h-11 sm:flex-row sm:gap-2 sm:rounded-xl sm:px-3 sm:text-base ${here ? "font-semibold text-pine sm:bg-pine-soft" : "text-muted hover:text-ink"}`}
              >
                <svg viewBox="0 0 24 24" className="size-6 sm:size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={p.icon} /></svg>
                {p.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
