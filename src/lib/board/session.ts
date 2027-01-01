import { boardApi } from "./client";
import { createSaver, SAVED, type BoardApi, type Saver, type SaverState } from "./saver";
import type { Board, BoardFile, Scene } from "./scene";

/** A board that is open, or was left with changes still to save. */
export interface Session {
  saver: Saver;
  /** The latest drawing, and every image the canvas holds by ID. */
  readonly scene: Scene;
  readonly files: Readonly<Record<string, BoardFile>>;
  /** The person changed the board. */
  edit(scene: Scene, files: Record<string, BoardFile>): void;
  /** Images arrived from the server. */
  hold(files: Record<string, BoardFile>): void;
  /** Another version takes the place of this one. Drops what was unsaved. */
  replace(board: Board): void;
  state(): SaverState;
  subscribe(listener: () => void): () => void;
}

// Kept outside React, so leaving the screen loses nothing. Loading the page afresh clears it.
const sessions = new Map<number, Session>();
const flushAll = () => sessions.forEach((s) => s.saver.flush());

let listening = false;
function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushAll(); });
  window.addEventListener("online", flushAll);
  window.addEventListener("beforeunload", (e) => { if ([...sessions.values()].some((s) => s.saver.unsaved())) e.preventDefault(); });
}

export function startSession(problem: number, { version, elements, background }: Board, api?: BoardApi): Session {
  listen();
  dropSession(problem);
  let state = SAVED;
  let scene: Scene = { elements, background };
  const files: Record<string, BoardFile> = {};
  const listeners = new Set<() => void>();
  const session: Session = {
    saver: createSaver({
      api: api ?? boardApi(problem, (id) => files[id]),
      version,
      read: () => scene,
      onState: (next) => {
        if (next.status === state.status && next.problem === state.problem && next.refused === state.refused) return;
        state = next;
        listeners.forEach((tell) => tell());
      },
    }),
    get scene() { return scene; },
    files,
    edit(next, held) {
      scene = next;
      Object.assign(files, held);
      session.saver.changed();
    },
    hold(held) { Object.assign(files, held); },
    replace(board) {
      scene = { elements: board.elements, background: board.background };
      session.saver.loaded(board.version);
    },
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
  sessions.set(problem, session);
  return session;
}

/** Waits for a board's last save. Returns its session if changes are still unsaved, otherwise forgets it. */
export async function resumeSession(problem: number): Promise<Session | null> {
  const session = sessions.get(problem);
  if (!session) return null;
  session.saver.flush();
  await session.saver.settled();
  if (sessions.get(problem) !== session) return null;
  if (session.saver.unsaved()) return session;
  dropSession(problem);
  return null;
}

/** Stops a board's saver and forgets its changes. */
export function dropSession(problem: number) {
  sessions.get(problem)?.saver.stop();
  sessions.delete(problem);
}
