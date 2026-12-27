import type { Subject } from "@/lib/subjects";

const ICONS: Record<Subject["key"], string> = {
  dsa: "M12 7.5v3M12 10.5 6.5 15M12 10.5l5.5 4.5M12 7.5a2.250 2.250 0 1 0 0-4.5 2.250 2.250 0 0 0 0 4.5ZM5.5 19.5a2.250 2.250 0 1 0 0-4.5 2.250 2.250 0 0 0 0 4.5ZM18.5 19.5a2.250 2.250 0 1 0 0-4.5 2.250 2.250 0 0 0 0 4.5Z",
  oop: "M12 3.5 19.5 7.750v8.5L12 20.5l-7.5-4.250v-8.5L12 3.5ZM4.5 7.750 12 12l7.5-4.250M12 12v8.5",
  os: "M7 7h10v10H7zM10 3.5V7M14 3.5V7M10 17v3.5M14 17v3.5M3.5 10H7M3.5 14H7M17 10h3.5M17 14h3.5",
  cn: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM3.5 12h17M12 3.5c2.5 2.5 3.5 5.3 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.3-3.5-8.5s1-6 3.5-8.5Z",
  lld: "M12 3.5 20.5 8 12 12.5 3.5 8 12 3.5ZM3.5 12 12 16.5 20.5 12M3.5 16 12 20.5 20.5 16",
  db: "M12 9c4.1 0 7.5-1.2 7.5-2.750S16.1 3.5 12 3.5 4.5 4.7 4.5 6.250 7.9 9 12 9ZM4.5 6.250v11.5c0 1.550 3.4 2.750 7.5 2.750s7.5-1.2 7.5-2.750V6.250M4.5 12c0 1.550 3.4 2.750 7.5 2.750s7.5-1.2 7.5-2.750",
  sd: "M4 4.5h16v6H4zM4 13.5h16v6H4zM7.5 7.5h.01M7.5 16.5h.01M11 7.5h5.5M11 16.5h5.5",
  other: "M12 6.5C10 5 7.5 4.5 4 4.5v13.5c3.5 0 6 .500 8 2 2-1.5 4.5-2 8-2V4.5c-3.5 0-6 .500-8 2ZM12 6.5V20",
};

export function SubjectIcon({ of, className = "size-5" }: { of: Subject["key"]; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[of]} /></svg>
  );
}

/** The subject's sign: its icon on its line colour. */
export function SubjectSign({ of, className = "size-8" }: { of: Subject["key"]; className?: string }) {
  return (
    <span data-subject={of} className={`inline-flex shrink-0 items-center justify-center rounded-lg bg-fill text-white ${className}`}><SubjectIcon of={of} className="size-[62%]" /></span>
  );
}
