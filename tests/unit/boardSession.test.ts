import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dropSession, resumeSession, startSession } from "@/lib/board/session";
import { fakeBoardApi } from "./fakeBoardApi";

const EMPTY = { version: null, elements: [], background: null };
const drawn = { elements: [{ id: "a", type: "freedraw" }], background: null };
const file = { id: "f1", mimeType: "image/png", dataURL: "data:image/png;base64,AA==", created: 1 };
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
let api: ReturnType<typeof fakeBoardApi>;
const open = () => {
  const s = startSession(7, EMPTY, api);
  s.edit(drawn, { f1: file });
  return s;
};

beforeEach(() => { vi.useFakeTimers(); api = fakeBoardApi(); });
afterEach(() => { dropSession(7); vi.useRealTimers(); });

describe("a board session", () => {
  it("is forgotten once it is saved, without waiting for the usual second", async () => {
    open();
    const back = resumeSession(7); await tick(0);
    expect(await back).toBeNull();
    expect(api.saves).toMatchObject([{ base: null, scene: drawn }]);
    expect(await resumeSession(7)).toBeNull();
  });
  it("comes back with its drawing, images and problem while it is unsaved", async () => {
    api.answer({ kind: "failed" }, { kind: "failed" });
    const s = open(); await tick(1000);
    const back = resumeSession(7); await tick(0);
    expect(await back).toBe(s);
    expect([s.scene, s.files, s.state().problem]).toEqual([drawn, { f1: file }, "failed"]);
    const told = vi.fn();
    const quiet = s.subscribe(told); await tick(60_000);
    expect(told).toHaveBeenCalled();
    expect(s.state()).toEqual({ status: "saved", problem: null, refused: null });
    quiet();
  });
  it("takes another version in place of its own", async () => {
    api.answer({ kind: "conflict", version: "theirs" });
    const s = open(); await tick(1000);
    const other = { version: "theirs", elements: [{ id: "b", type: "text" }], background: "#eee" };
    s.replace(other); await tick(60_000);
    expect(s.scene).toEqual({ elements: other.elements, background: "#eee" });
    expect([s.state().status, s.saver.version(), api.saves.length]).toEqual(["saved", "theirs", 1]);
  });
  it("stops saving once it is dropped", async () => {
    api.answer({ kind: "failed" });
    open(); await tick(1000);
    dropSession(7); await tick(60_000);
    expect(api.saves).toHaveLength(1);
    expect(await resumeSession(7)).toBeNull();
  });
  it("keeps boards apart", async () => {
    api.answer({ kind: "failed" });
    open(); await tick(1000);
    expect(await resumeSession(8)).toBeNull();
  });
});
