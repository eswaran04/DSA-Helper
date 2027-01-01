import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSaver, type Saver, type SaveResult, type SaverState } from "@/lib/board/saver";
import type { BoardElement, Scene } from "@/lib/board/scene";
import { fakeBoardApi } from "./fakeBoardApi";

const stroke = (id: string): BoardElement => ({ id, type: "freedraw" });
const picture = (id: string, fileId: string): BoardElement => ({ id, type: "image", fileId });
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

let api: ReturnType<typeof fakeBoardApi>;
let s: Saver;
let drawing: BoardElement[];
let seen: SaverState[];
const now = (): Scene => ({ elements: drawing, background: null });
const state = () => seen.at(-1)!;

beforeEach(() => {
  vi.useFakeTimers();
  api = fakeBoardApi();
  drawing = [stroke("a")];
  seen = [];
  let n = 0;
  s = createSaver({ api, version: null, read: now, onState: (x) => seen.push(x), newVersion: () => `v${++n}` });
});
afterEach(() => { vi.useRealTimers(); });

describe("when to save", () => {
  it("waits a second after the last change, then saves once", async () => {
    s.changed(); await tick(900); s.changed(); await tick(999);
    expect(api.saves).toHaveLength(0);
    expect(state().status).toBe("saving");
    expect(s.unsaved()).toBe(true);
    await tick(1);
    expect(api.saves).toEqual([{ base: null, version: "v1", scene: now() }]);
    expect(state()).toEqual({ status: "saved", problem: null, refused: null });
    expect([s.unsaved(), s.version()]).toEqual([false, "v1"]);
    await tick(60_000);
    expect(api.saves).toHaveLength(1);
  });
  it("saves every 10 seconds while drawing goes on", async () => {
    for (let i = 0; i < 25; i++) { s.changed(); await tick(500); }
    expect(api.saves).toHaveLength(1);
  });
  it("saves what is on the board when the save starts", async () => {
    s.changed(); drawing = [stroke("a"), stroke("b")]; await tick(1000);
    expect(api.saves[0].scene.elements).toHaveLength(2);
  });
  it("never runs two saves at once, and sends what changed meanwhile next", async () => {
    const first = api.hold();
    s.changed(); s.flush(); s.changed(); s.flush(); await tick(5000);
    expect(api.saves).toHaveLength(1);
    first.release({ kind: "saved", version: "v1" }); await tick(1000);
    expect(api.saves.map((x) => x.base)).toEqual([null, "v1"]);
    expect(state().status).toBe("saved");
  });
  it("saves a change made during a save a second later, without a flush", async () => {
    const first = api.hold();
    s.changed(); await tick(1000); s.changed();
    first.release({ kind: "saved", version: "v1" }); await tick(0);
    expect([state().status, s.unsaved(), api.saves.length]).toEqual(["saving", true, 1]);
    await tick(1000);
    expect(api.saves).toHaveLength(2);
  });
  it("flush without changes saves nothing", async () => {
    s.flush(); await tick(60_000);
    expect(api.saves).toHaveLength(0);
  });
});

describe("when a save fails", () => {
  it("tries again at growing gaps, and at once when back online", async () => {
    api.answer(...Array<SaveResult>(7).fill({ kind: "failed" }));
    s.changed(); await tick(1000);
    expect(state()).toMatchObject({ status: "notSaved", problem: "failed" });
    for (const [i, gap] of [2, 4, 8, 16, 30, 30].entries()) {
      await tick(gap * 1000 - 1); expect(api.saves).toHaveLength(i + 1);
      await tick(1); expect(api.saves).toHaveLength(i + 2);
    }
    s.flush(); await tick(0);
    expect(state().status).toBe("saved");
    await tick(60_000);
    expect(api.saves).toHaveLength(8);
  });
  it("starts the gaps afresh after a save that worked", async () => {
    api.answer({ kind: "failed" }, { kind: "failed" });
    s.changed(); await tick(7000);
    expect(state().status).toBe("saved");
    api.answer({ kind: "failed" });
    s.changed(); await tick(3000);
    expect(state().status).toBe("saved");
  });
  it("tries a drawing that is too big again only after a change", async () => {
    api.answer({ kind: "tooBig" });
    s.changed(); await tick(1000); s.flush(); await tick(60_000);
    expect(api.saves).toHaveLength(1);
    expect(state()).toMatchObject({ status: "notSaved", problem: "tooBig" });
    s.changed(); await tick(1000);
    expect(state()).toEqual({ status: "saved", problem: null, refused: null });
  });
  it("tries again on a flush after a logout", async () => {
    api.answer({ kind: "loggedOut" });
    s.changed(); await tick(60_000);
    expect(api.saves).toHaveLength(1);
    expect(state().problem).toBe("loggedOut");
    s.flush(); await tick(0);
    expect(state().status).toBe("saved");
  });
  it("keeps the changes after a 404, which another person's login also gives, and tries again", async () => {
    api.answer({ kind: "gone" }, { kind: "gone" });
    s.changed(); await tick(60_000);
    expect(api.saves).toHaveLength(1);
    expect([state().status, state().problem, s.unsaved()]).toEqual(["notSaved", "gone", true]);
    s.changed(); await tick(1000);
    expect([api.saves.length, state().problem]).toEqual([2, "gone"]);
    s.flush(); await tick(0);
    expect(state()).toEqual({ status: "saved", problem: null, refused: null });
    expect(s.unsaved()).toBe(false);
  });
  it("goes on after an error nobody expected", async () => {
    vi.spyOn(api, "save").mockRejectedValueOnce(new Error("broken"));
    vi.spyOn(api, "upload").mockRejectedValueOnce(new Error("broken"));
    s.changed(); await tick(1000);
    expect(state()).toMatchObject({ status: "notSaved", problem: "failed" });
    api.answer({ kind: "missing", files: ["f1"] });
    await tick(2000);
    expect(state().problem).toBe("failed");
    await tick(4000);
    expect(state()).toEqual({ status: "saved", problem: null, refused: null });
  });
});

describe("images", () => {
  it("are uploaded when missing, and the board is saved again", async () => {
    api.answer({ kind: "missing", files: ["f1", "f2"] });
    s.changed(); await tick(1000);
    expect(api.uploads).toEqual(["f1", "f2"]);
    expect(api.saves).toHaveLength(2);
    expect(state().status).toBe("saved");
  });
  it("that are refused do not stop the rest, until they are gone", async () => {
    drawing = [stroke("a"), picture("p", "f1")];
    api.answer({ kind: "missing", files: ["f1"] });
    api.answerUpload({ kind: "refused", reason: "This image is over 4 MB." });
    s.changed(); await tick(1000);
    expect(api.saves[1].scene.elements).toEqual([stroke("a")]);
    expect(state()).toEqual({ status: "saved", problem: null, refused: "This image is over 4 MB." });
    drawing = [stroke("a")]; s.changed(); await tick(1000);
    expect(state().refused).toBeNull();
  });
  it("that cannot be sent end the save, which is tried again", async () => {
    api.answer({ kind: "missing", files: ["f1"] });
    api.answerUpload({ kind: "failed" });
    s.changed(); await tick(1000);
    expect([state().problem, api.saves.length]).toEqual(["failed", 1]);
    await tick(2000);
    expect(state().status).toBe("saved");
  });
  it("do not make it go round for ever when they never arrive", async () => {
    api.answer(...Array<SaveResult>(50).fill({ kind: "missing", files: ["f1"] }));
    s.changed(); await tick(1000);
    expect(state().problem).toBe("failed");
    expect(api.saves.length).toBeLessThan(6);
  });
});

describe("two devices", () => {
  it("stops and asks after a conflict, then saves over the named version", async () => {
    api.answer({ kind: "conflict", version: "theirs" });
    s.changed(); await tick(1000); s.changed(); s.flush(); await tick(60_000);
    expect(api.saves).toHaveLength(1);
    expect(state()).toMatchObject({ status: "notSaved", problem: "conflict" });
    s.keepMine(); await tick(0);
    expect(api.saves[1].base).toBe("theirs");
    expect(state().status).toBe("saved");
  });
  it("drops unsaved changes when the other version is loaded", async () => {
    api.answer({ kind: "conflict", version: "theirs" });
    s.changed(); await tick(1000); s.loaded("theirs"); await tick(60_000);
    expect(api.saves).toHaveLength(1);
    expect([s.unsaved(), s.version(), state().status]).toEqual([false, "theirs", "saved"]);
    s.changed(); await tick(1000);
    expect(api.saves[1].base).toBe("theirs");
  });
  it("goes on from its own save when the answer was lost", async () => {
    api.answer({ kind: "failed" }, { kind: "conflict", version: "v1" });
    s.changed(); await tick(1000); await tick(2000);
    expect(api.saves.map((x) => x.base)).toEqual([null, null, "v1"]);
    expect(state()).toEqual({ status: "saved", problem: null, refused: null });
    expect(seen.some((x) => x.problem === "conflict")).toBe(false);
  });
  it("does the same after clearing the board, but still asks about another device's save", async () => {
    drawing = [];
    api.answer({ kind: "failed" }, { kind: "conflict", version: null }, { kind: "saved", version: null });
    s.changed(); await tick(3000);
    expect(state().status).toBe("saved");
    drawing = [stroke("a")];
    api.answer({ kind: "failed" }, { kind: "conflict", version: "theirs" });
    s.changed(); await tick(3000);
    expect(state().problem).toBe("conflict");
  });
  it("asks when another device cleared the board", async () => {
    api.answer({ kind: "failed" }, { kind: "conflict", version: null });
    s.changed(); await tick(3000);
    expect(state().problem).toBe("conflict");
  });
});

describe("leaving", () => {
  const ended = () => {
    let done = false;
    s.settled().then(() => { done = true; });
    return () => done;
  };
  it("settled waits for the save, and ends on a failure", async () => {
    const idle = ended(); await tick(0);
    expect(idle()).toBe(true);
    const held = api.hold();
    s.changed(); s.flush();
    const saving = ended(); await tick(5000);
    expect(saving()).toBe(false);
    held.release({ kind: "saved", version: "v1" }); await tick(0);
    expect(saving()).toBe(true);
    api.answer({ kind: "failed" });
    s.changed();
    const failing = ended(); await tick(999);
    expect(failing()).toBe(false);
    await tick(1);
    expect(failing()).toBe(true);
  });
  it("stop ends the retries", async () => {
    api.answer({ kind: "failed" });
    s.changed(); await tick(1000); s.stop(); s.changed(); s.flush(); await tick(60_000);
    expect(api.saves).toHaveLength(1);
    expect(s.unsaved()).toBe(false);
  });
});
