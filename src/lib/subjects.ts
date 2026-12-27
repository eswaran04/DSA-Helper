export interface Subject {
  /** Picks the colours in globals.css. */
  key: "dsa" | "oop" | "os" | "cn" | "lld" | "db" | "sd" | "other";
  name: string;
  short: string;
}

const SUBJECTS: (Subject & { also: string[] })[] = [
  { key: "dsa", name: "DSA", short: "DSA", also: ["dsa", "datastructuresandalgorithms", "algorithms"] },
  { key: "oop", name: "Object-oriented programming", short: "OOP", also: ["oop", "oops", "objectorientedprogramming"] },
  { key: "os", name: "Operating systems", short: "OS", also: ["os", "operatingsystem", "operatingsystems"] },
  { key: "cn", name: "Computer networks", short: "Networks", also: ["cn", "computernetwork", "computernetworks", "networks", "networking"] },
  { key: "lld", name: "Low-level design", short: "LLD", also: ["lld", "lowleveldesign"] },
  { key: "db", name: "Databases and SQL", short: "DBMS", also: ["db", "dbms", "sql", "database", "databases"] },
  { key: "sd", name: "System design", short: "System design", also: ["sd", "hld", "systemdesign", "highleveldesign"] },
];

/** Reads whatever the sheet calls a subject. A list without subjects is a DSA list. */
export function subjectOf(raw: string | null): Subject {
  const text = raw?.trim();
  if (!text) return SUBJECTS[0];
  const key = text.toLowerCase().replace(/[^a-z]/g, "");
  const known = SUBJECTS.find((s) => s.also.includes(key));
  if (known) return known;
  const words = text.replace(/[-_]+/g, " ");
  const name = words[0].toUpperCase() + words.slice(1);
  return { key: "other", name, short: name };
}

/** Lessons are read or watched. Everything else is something to solve. */
export function isLesson(link: string | null): boolean {
  return link !== null && URL.canParse(link) && /^\/learning\//.test(new URL(link).pathname);
}

/** A sheet can list several topics in one cell. */
export const topicsOf = (raw: string | null): string[] => (raw ?? "").split("|").map((t) => t.trim()).filter(Boolean);
