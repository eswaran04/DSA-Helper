import { notFound } from "next/navigation";
import { Board } from "@/components/Board";
import { getDb } from "@/db";
import { findItem } from "@/db/boards";
import { requireUser } from "@/lib/auth";
import { itemId } from "@/lib/board/check";
import { isLesson } from "@/lib/subjects";

export const dynamic = "force-dynamic";

/** Outside the (app) group, whose menu and width would cover the canvas. So it checks the login itself. */
export default async function BoardPage({ params }: PageProps<"/board/[problem]">) {
  const user = await requireUser();
  const id = itemId((await params).problem);
  const item = id === null ? null : await findItem(await getDb(), user.id, id);
  if (!item) notFound();
  return <Board key={item.id} item={{ ...item, lesson: isLesson(item.link) }} />;
}
