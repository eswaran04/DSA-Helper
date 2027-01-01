import { loadImage, saveImage } from "@/db/boards";
import { FILE_ID, IMAGE_BYTES, IMAGE_TYPES, readBody } from "@/lib/board/check";
import { enter, notFound, nothing, refuse } from "../../../enter";

type Context = RouteContext<"/api/board/[problem]/images/[file]">;

export async function GET(_request: Request, { params }: Context) {
  const who = await enter(params);
  if (who instanceof Response) return who;
  const image = await loadImage(who.db, who.user, who.problem, (await params).file);
  if (!image) return notFound();
  return new Response(image.bytes as BodyInit, {
    headers: {
      "content-type": image.mimeType,
      // An SVG opened by itself could otherwise run code as this site.
      "content-disposition": "attachment",
      "content-security-policy": "default-src 'none'; sandbox",
      // The ID stands for what is in the image, so it never changes. Each login has its own copy.
      "cache-control": "private, max-age=31536000, immutable",
      vary: "Cookie",
    },
  });
}

export async function PUT(request: Request, { params }: Context) {
  const who = await enter(params);
  if (who instanceof Response) return who;
  const { file } = await params;
  if (!FILE_ID.test(file)) return refuse(400, "Bad request");
  const mimeType = request.headers.get("content-type") ?? "";
  if (!IMAGE_TYPES.includes(mimeType)) return refuse(415, "Not an image");
  const bytes = await readBody(request, IMAGE_BYTES);
  if (!bytes) return refuse(413, "Too large");
  if (bytes.length === 0) return refuse(400, "Bad request");

  const result = await saveImage(who.db, who.user, who.problem, file, { mimeType, bytes });
  if (result === "gone") return notFound();
  return result === "full" ? refuse(507, "No room left") : nothing();
}
