"use client";

import Link from "next/link";

let followed = false;
/** Whether the open board was reached from another page here, so going back leads to that page. */
export const cameFromApp = () => followed;
export const leftBoard = () => { followed = false; };

interface Props {
  item: number;
  title: string;
  /** Something is on the board. */
  filled: boolean;
  className?: string;
}

export function BoardLink({ item, title, filled, className }: Props) {
  return (
    <Link href={`/board/${item}`} prefetch={false} className={className} aria-label={`Board for ${title}${filled ? ", has notes" : ""}`} onClick={() => { followed = true; }}>
      <svg viewBox="0 0 24 24" className="size-[1.1em] shrink-0" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M15.5 4.5 19.5 8.5 8.5 19.5 3.5 20.5 4.5 15.5Z" />
      </svg>
      Board
    </Link>
  );
}
