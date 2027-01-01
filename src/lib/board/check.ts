import { z } from "zod";

// What the server accepts from a browser. Vercel refuses any request above 4.5 MB.

export const SCENE_BYTES = 4_000_000;
/** Excalidraw's own limit, after it has shrunk an image. */
export const IMAGE_BYTES = 4 * 1024 * 1024;
/** Every kind of image Excalidraw takes. */
export const IMAGE_TYPES = ["svg+xml", "png", "jpeg", "gif", "webp", "bmp", "x-icon", "avif", "jfif"].map((t) => `image/${t}`);
export const FILE_ID = /^[\w-]{1,100}$/;

// Excalidraw decides what else an element holds, so the rest is kept as it is.
const element = z.looseObject({ id: z.string().min(1).max(100), type: z.string().min(1).max(40), fileId: z.string().nullish() })
  .refine((e) => e.type !== "image" || !e.fileId || FILE_ID.test(e.fileId));

export const saveInput = z.object({
  base: z.uuid().nullable(),
  version: z.uuid(),
  elements: z.array(element),
  background: z.string().max(40).nullable(),
});

/** An item's ID from an address, or null when it cannot be one. */
export const itemId = (param: string): number | null => (/^[1-9]\d{0,8}$/.test(param) ? Number(param) : null);

/** The body of a request, or null when it is larger than allowed. */
export async function readBody(request: Request, max: number): Promise<Uint8Array | null> {
  if (Number(request.headers.get("content-length")) > max) return null;
  const body = new Uint8Array(await request.arrayBuffer());
  return body.length > max ? null : body;
}
