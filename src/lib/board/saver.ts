import { imagesIn, withoutImages, type Scene } from "./scene";

// Decides when a board is saved, tried again or asked about. It knows nothing of React, Excalidraw or the network.

const WAIT = 1000;
/** Someone who never pauses is still saved this often. */
const LONGEST_WAIT = 10_000;
const RETRY = 2000;
const LONGEST_RETRY = 30_000;
/** Uploading what is missing takes two saves, and recognising a lost one takes one more. */
const ROUNDS = 4;

export type SaveResult =
  | { kind: "saved" | "conflict"; version: string | null }
  | { kind: "missing"; files: string[] }
  | { kind: "tooBig" | "loggedOut" | "gone" | "failed" };
export type UploadResult = { kind: "stored" | "loggedOut" | "gone" | "failed" } | { kind: "refused"; reason: string };

export interface BoardApi {
  save(base: string | null, version: string, scene: Scene): Promise<SaveResult>;
  upload(file: string): Promise<UploadResult>;
}

/** "gone" is also the answer to another person's login, so it does not end the saving for good. */
export type SaveProblem = "conflict" | "tooBig" | "loggedOut" | "gone" | "failed";

export interface SaverState {
  /** "saving" also covers the short wait before a save. */
  status: "saved" | "saving" | "notSaved";
  problem: SaveProblem | null;
  /** Why an image that is still on the board was not saved. */
  refused: string | null;
}

export const SAVED: SaverState = { status: "saved", problem: null, refused: null };

export interface Saver {
  changed(): void;
  /** Saves now if anything is unsaved: the page is being hidden, came back, or is online again. */
  flush(): void;
  /** After a conflict: save over the version the server named. */
  keepMine(): void;
  /** Another version was put on the canvas. Drops what was unsaved. */
  loaded(version: string | null): void;
  unsaved(): boolean;
  version(): string | null;
  /** When everything is saved, or saving has hit a problem. */
  settled(): Promise<void>;
  /** Saves nothing more. */
  stop(): void;
}

interface Options {
  api: BoardApi;
  version: string | null;
  /** What is on the board now. */
  read: () => Scene;
  onState: (s: SaverState) => void;
  newVersion?: () => string;
}

export function createSaver({ api, version, read, onState, newVersion = () => crypto.randomUUID() }: Options): Saver {
  let base = version;
  /** The version that was there instead of ours. */
  let theirs: string | null = null;
  /** Changes so far, and how many of them the last try and the last finished save held. */
  let edits = 0, tried = 0, saved = 0;
  let running = false;
  /** A flush came during a save, so the next one does not wait. */
  let hurry = false;
  let problem: SaveProblem | null = null;
  let failures = 0;
  let firstChange: number | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Goes up when the board is replaced or left, so that an answer still on its way is ignored. */
  let era = 0;
  let stopped = false;
  /** Versions sent without an answer since, and whether each was an empty board. One of them may have arrived. */
  const sent = new Map<string, boolean>();
  const refused = new Map<string, string>();
  let waiting: (() => void)[] = [];

  const report = () => {
    const reason = imagesIn(read().elements).map((f) => refused.get(f)).find((r) => r !== undefined);
    onState({ status: problem ? "notSaved" : running || edits !== saved ? "saving" : "saved", problem, refused: reason ?? null });
    if (running || (!problem && edits !== saved)) return;
    for (const done of waiting) done();
    waiting = [];
  };
  const after = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(save, ms);
  };
  const afterChange = () => {
    firstChange ??= Date.now();
    after(Math.max(0, Math.min(WAIT, firstChange + LONGEST_WAIT - Date.now())));
  };
  const isOurs = (v: string | null) => (v === null ? [...sent.values()].includes(true) : sent.has(v));

  /** One save with everything it needs. Returns what stopped it, or null when it worked. */
  async function attempt(turn: number): Promise<SaveProblem | null> {
    for (let round = 0; round < ROUNDS; round++) {
      tried = edits;
      const scene = withoutImages(read(), new Set(refused.keys()));
      const next = newVersion();
      sent.set(next, scene.elements.length === 0);
      const result = await api.save(base, next, scene);
      if (turn !== era) return null;
      if (result.kind === "saved") {
        base = result.version;
        saved = tried;
        sent.clear();
        return null;
      }
      if (result.kind === "conflict") {
        // An earlier save arrived, but its answer was lost.
        if (isOurs(result.version)) {
          base = result.version;
          continue;
        }
        theirs = result.version;
        return "conflict";
      }
      if (result.kind !== "missing") return result.kind;
      for (const file of result.files) {
        const upload = await api.upload(file);
        if (turn !== era) return null;
        if (upload.kind === "refused") refused.set(file, upload.reason);
        else if (upload.kind !== "stored") return upload.kind;
      }
    }
    return "failed";
  }

  async function save() {
    clearTimeout(timer);
    firstChange = null;
    running = true;
    hurry = false;
    report();
    const turn = era;
    // Without this, one unexpected error would leave it running for ever and nothing would be saved again.
    const result = await attempt(turn).catch((): SaveProblem => "failed");
    if (turn !== era) return;
    running = false;
    problem = result;
    failures = problem === "failed" ? failures + 1 : 0;
    if (problem === "failed") after(Math.min(RETRY * 2 ** (failures - 1), LONGEST_RETRY));
    else if (problem !== "conflict" && edits !== tried) {
      if (hurry) return void save();
      afterChange();
    }
    report();
  }

  /** Starts over from a version that is on the canvas, or leaves for good. */
  const reset = () => {
    era++;
    clearTimeout(timer);
    firstChange = null;
    running = hurry = false;
    problem = null;
    failures = 0;
    saved = tried = edits;
    sent.clear();
    refused.clear();
    report();
  };
  const unsaved = () => edits !== saved;

  return {
    changed() {
      if (stopped) return;
      edits++;
      // A failed save already has its next try, and a conflict waits for an answer.
      if (!running && problem !== "failed" && problem !== "conflict") afterChange();
      report();
    },
    flush() {
      if (!unsaved() || problem === "conflict" || (problem === "tooBig" && edits === tried)) return;
      if (running) hurry = true;
      else void save();
    },
    keepMine() {
      if (problem !== "conflict") return;
      base = theirs;
      problem = null;
      sent.clear();
      void save();
    },
    loaded(v) {
      base = v;
      reset();
    },
    unsaved,
    version: () => base,
    settled: () => new Promise((done) => {
      if (running || (!problem && edits !== saved)) waiting.push(done);
      else done();
    }),
    stop() {
      stopped = true;
      reset();
    },
  };
}
