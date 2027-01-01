/** One thing on a board: a stroke, a shape, text or an image. Excalidraw decides the rest of its fields. */
export interface BoardElement {
  id: string;
  type: string;
  fileId?: string | null;
  [key: string]: unknown;
}

export interface Scene {
  elements: BoardElement[];
  background: string | null;
}

/** A scene as it is stored. The version is null for a board with nothing on it. */
export interface Board extends Scene {
  version: string | null;
}

/** An image as the canvas holds it. */
export interface BoardFile {
  id: string;
  mimeType: string;
  dataURL: string;
  created: number;
}

/** The images a drawing uses, each once. */
export const imagesIn = (elements: BoardElement[]): string[] =>
  [...new Set(elements.flatMap((e) => (e.type === "image" && e.fileId ? [e.fileId] : [])))];

export const withoutImages = (scene: Scene, files: ReadonlySet<string>): Scene =>
  ({ ...scene, elements: scene.elements.filter((e) => e.type !== "image" || !e.fileId || !files.has(e.fileId)) });
