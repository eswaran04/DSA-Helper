import type { BoardApi, SaveResult, UploadResult } from "@/lib/board/saver";
import type { Scene } from "@/lib/board/scene";

/** Records what it is asked, and answers from a list. Without one, a save works and an upload is stored. */
export function fakeBoardApi() {
  const answers: (SaveResult | Promise<SaveResult>)[] = [];
  const uploadAnswers: UploadResult[] = [];
  const saves: { base: string | null; version: string; scene: Scene }[] = [];
  const uploads: string[] = [];
  const api: BoardApi = {
    save: async (base, version, scene) => {
      saves.push({ base, version, scene });
      return answers.shift() ?? { kind: "saved", version: scene.elements.length ? version : null };
    },
    upload: async (file) => {
      uploads.push(file);
      return uploadAnswers.shift() ?? { kind: "stored" };
    },
  };
  return {
    ...api, saves, uploads,
    answer: (...list: SaveResult[]) => { answers.push(...list); },
    answerUpload: (...list: UploadResult[]) => { uploadAnswers.push(...list); },
    /** Makes the next save wait until it is released. */
    hold() {
      let release!: (r: SaveResult) => void;
      answers.push(new Promise<SaveResult>((done) => { release = done; }));
      return { release };
    },
  };
}
