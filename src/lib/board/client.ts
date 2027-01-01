import type { BoardApi } from "./saver";
import type { Board, BoardFile } from "./scene";

// The browser's calls to /api/board, with every answer turned into what it means.

const boardUrl = (problem: number) => `/api/board/${problem}`;
const imageUrl = (problem: number, file: string) => `${boardUrl(problem)}/images/${encodeURIComponent(file)}`;

/** Enough for 4 MB on a slow connection. A request that never answers would hold up every save after it. */
const LONGEST = 120_000;
/** Null when the request did not get through. */
const ask = (url: string, init?: RequestInit) => fetch(url, { ...init, signal: AbortSignal.timeout(LONGEST) }).catch(() => null);
const body = <T>(r: Response): Promise<T | null> => r.json().catch(() => null);

const problemOf = (r: Response | null) => (r?.status === 401 ? "loggedOut" : r?.status === 404 ? "gone" : "failed");

const REFUSALS: Record<number, string> = {
  400: "This kind of image cannot be saved.",
  413: "This image is over 4 MB, so it is not saved.",
  415: "This kind of image cannot be saved.",
  507: "There is no room for more images, so this one is not saved.",
};

/** Null when the image is damaged, which one from an opened file can be. */
const toBytes = (dataURL: string) => {
  const [start, data] = dataURL.split(",", 2);
  if (!start.endsWith(";base64") || !data) return null;
  try {
    return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
};
const toDataURL = (bytes: Uint8Array, type: string) => {
  let text = "";
  // All at once would be too many arguments for one call.
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(text)}`;
};

/** `file` finds an image on the canvas by its ID. */
export function boardApi(problem: number, file: (id: string) => BoardFile | undefined): BoardApi {
  return {
    async save(base, version, scene) {
      const r = await ask(boardUrl(problem), { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ base, version, ...scene }) });
      if (r?.status === 413) return { kind: "tooBig" };
      if (r?.status === 200 || r?.status === 409) {
        const answer = await body<{ version: string | null }>(r);
        return answer ? { kind: r.status === 200 ? "saved" : "conflict", version: answer.version } : { kind: "failed" };
      }
      if (r?.status === 422) {
        const answer = await body<{ missing: string[] }>(r);
        return answer ? { kind: "missing", files: answer.missing } : { kind: "failed" };
      }
      return { kind: problemOf(r) };
    },
    async upload(id) {
      const image = file(id);
      const bytes = image && toBytes(image.dataURL);
      if (!image || !bytes) return { kind: "refused", reason: "This image could not be read, so it is not saved." };
      const r = await ask(imageUrl(problem, id), { method: "PUT", headers: { "content-type": image.mimeType }, body: bytes });
      if (r?.ok) return { kind: "stored" };
      const reason = r && REFUSALS[r.status];
      return reason ? { kind: "refused", reason } : { kind: problemOf(r) };
    },
  };
}

/** "same" when `have` is still the current version. */
export async function fetchBoard(problem: number, have: string | null): Promise<Board | "same" | "loggedOut" | "gone" | "failed"> {
  const r = await ask(have ? `${boardUrl(problem)}?have=${have}` : boardUrl(problem));
  if (r?.status === 204) return "same";
  return r?.ok ? ((await body<Board>(r)) ?? "failed") : problemOf(r);
}

export async function fetchImage(problem: number, file: string): Promise<BoardFile | null> {
  const r = await ask(imageUrl(problem, file));
  const bytes = r?.ok ? await r.arrayBuffer().catch(() => null) : null;
  if (!r || !bytes) return null;
  const mimeType = r.headers.get("content-type") ?? "image/png";
  return { id: file, mimeType, dataURL: toDataURL(new Uint8Array(bytes), mimeType), created: Date.now() };
}
