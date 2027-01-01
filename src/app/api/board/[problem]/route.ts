import { loadBoard, saveBoard } from "@/db/boards";
import { readBody, saveInput, SCENE_BYTES } from "@/lib/board/check";
import { answer, enter, notFound, nothing, refuse } from "../enter";

type Context = RouteContext<"/api/board/[problem]">;

/** The board, or 204 when the browser already has this version. */
export async function GET(request: Request, { params }: Context) {
  const who = await enter(params);
  if (who instanceof Response) return who;
  const board = await loadBoard(who.db, who.user, who.problem);
  if (!board) return notFound();
  const have = new URL(request.url).searchParams.get("have");
  return have !== null && have === board.version ? nothing() : answer(board);
}

const parse = (body: Uint8Array): unknown => {
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    return null;
  }
};

export async function PUT(request: Request, { params }: Context) {
  const who = await enter(params);
  if (who instanceof Response) return who;
  const body = await readBody(request, SCENE_BYTES);
  if (!body) return refuse(413, "Too large");
  const save = saveInput.safeParse(parse(body));
  if (!save.success) return refuse(400, "Bad request");

  const result = await saveBoard(who.db, who.user, who.problem, save.data);
  switch (result.status) {
    case "saved": return answer({ version: result.version });
    case "conflict": return answer({ version: result.version }, 409);
    case "missing": return answer({ missing: result.files }, 422);
    case "gone": return notFound();
  }
}
