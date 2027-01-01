import { afterEach, describe, expect, it, vi } from "vitest";
import { boardApi, fetchBoard, fetchImage } from "@/lib/board/client";
import type { BoardFile } from "@/lib/board/scene";

const file: BoardFile = { id: "f1", mimeType: "image/png", dataURL: "data:image/png;base64,iVAA/w==", created: 1 };
const asked = vi.fn<typeof fetch>();
const reply = (status: number, body?: unknown) =>
  asked.mockResolvedValueOnce(new Response(body === undefined ? null : JSON.stringify(body), { status }));
vi.stubGlobal("fetch", asked);
afterEach(() => { asked.mockReset(); });

const scene = { elements: [{ id: "a", type: "freedraw" }], background: "#fff" };
const api = boardApi(7, (id) => (id === "f1" ? file : undefined));

describe("saving", () => {
  it("sends the board, and understands every answer", async () => {
    const cases: [number, unknown, unknown][] = [
      [200, { version: "v2" }, { kind: "saved", version: "v2" }],
      [200, { version: null }, { kind: "saved", version: null }],
      [409, { version: "v9" }, { kind: "conflict", version: "v9" }],
      [422, { missing: ["f1"] }, { kind: "missing", files: ["f1"] }],
      [413, undefined, { kind: "tooBig" }],
      [401, undefined, { kind: "loggedOut" }],
      [404, undefined, { kind: "gone" }],
      [400, undefined, { kind: "failed" }],
      [500, undefined, { kind: "failed" }],
      [200, undefined, { kind: "failed" }],
    ];
    for (const [status, body, result] of cases) {
      reply(status, body);
      expect(await api.save("v1", "v2", scene), String(status)).toEqual(result);
    }
    asked.mockRejectedValueOnce(new TypeError("offline"));
    expect(await api.save("v1", "v2", scene)).toEqual({ kind: "failed" });
    const [url, init] = asked.mock.calls[0];
    expect([url, init?.method, JSON.parse(String(init?.body))]).toEqual(["/api/board/7", "PUT", { base: "v1", version: "v2", ...scene }]);
  });
});

describe("images", () => {
  it("are sent as raw bytes, and a refusal says why", async () => {
    const cases: [number, unknown][] = [
      [204, { kind: "stored" }],
      [413, { kind: "refused", reason: "This image is over 4 MB, so it is not saved." }],
      [415, { kind: "refused", reason: "This kind of image cannot be saved." }],
      [400, { kind: "refused", reason: "This kind of image cannot be saved." }],
      [507, { kind: "refused", reason: "There is no room for more images, so this one is not saved." }],
      [401, { kind: "loggedOut" }],
      [404, { kind: "gone" }],
      [500, { kind: "failed" }],
    ];
    for (const [status, result] of cases) {
      reply(status);
      expect(await api.upload("f1"), String(status)).toEqual(result);
    }
    const [url, init] = asked.mock.calls[0];
    expect([url, init?.method, init?.headers]).toEqual(["/api/board/7/images/f1", "PUT", { "content-type": "image/png" }]);
    expect([...(init?.body as Uint8Array)]).toEqual([137, 80, 0, 255]);
  });
  it("that the canvas does not hold, or that are damaged, are refused without asking", async () => {
    const unreadable = { kind: "refused", reason: "This image could not be read, so it is not saved." };
    expect(await api.upload("f2")).toEqual(unreadable);
    const damaged = boardApi(7, () => ({ ...file, dataURL: "data:image/png;base64,%%%" }));
    expect(await damaged.upload("f1")).toEqual(unreadable);
    expect(asked).not.toHaveBeenCalled();
  });
  it("come back as the canvas wants them", async () => {
    asked.mockResolvedValueOnce(new Response(new Uint8Array([137, 80, 0, 255]), { headers: { "content-type": "image/png" } }));
    expect(await fetchImage(7, "f1")).toEqual({ ...file, created: expect.any(Number) });
    reply(404);
    expect(await fetchImage(7, "f1")).toBeNull();
  });
});

describe("loading", () => {
  it("understands every answer", async () => {
    const board = { version: "v1", ...scene };
    reply(200, board);
    expect(await fetchBoard(7, null)).toEqual(board);
    expect(asked.mock.calls[0][0]).toBe("/api/board/7");
    reply(204);
    expect(await fetchBoard(7, "v1")).toBe("same");
    expect(asked.mock.calls[1][0]).toBe("/api/board/7?have=v1");
    for (const [status, result] of [[401, "loggedOut"], [404, "gone"], [500, "failed"]] as const) {
      reply(status);
      expect(await fetchBoard(7, null), String(status)).toBe(result);
    }
    asked.mockRejectedValueOnce(new TypeError("offline"));
    expect(await fetchBoard(7, null)).toBe("failed");
  });
});

it("a request that never answers is given up after two minutes", async () => {
  const end = new AbortController();
  const limit = vi.spyOn(AbortSignal, "timeout").mockReturnValue(end.signal);
  asked.mockImplementation((_, init) => new Promise((_done, fail) => { init?.signal?.addEventListener("abort", () => fail(new DOMException("", "TimeoutError"))); }));
  const answers = Promise.all([api.save("v1", "v2", scene), api.upload("f1"), fetchBoard(7, null), fetchImage(7, "f1")]);
  end.abort();
  expect(await answers).toEqual([{ kind: "failed" }, { kind: "failed" }, "failed", null]);
  expect(limit.mock.calls).toEqual(Array(4).fill([120_000]));
  limit.mockRestore();
});
