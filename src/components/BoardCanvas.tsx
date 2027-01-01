"use client";

import { CaptureUpdateAction, Excalidraw, MainMenu, hashElementsVersion, restoreElements } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { useCallback, useRef, useSyncExternalStore, type ComponentProps } from "react";
import type { BoardFile, Scene } from "@/lib/board/scene";

declare global {
  interface Window { EXCALIDRAW_ASSET_PATH?: string }
}

// Only this file may import Excalidraw, and it is only loaded in the browser. It is large and needs a window.
window.EXCALIDRAW_ASSET_PATH = "/excalidraw/";

type Props = ComponentProps<typeof Excalidraw>;
type Api = Parameters<NonNullable<Props["excalidrawAPI"]>>[0];
type Drawn = Parameters<NonNullable<Props["onChange"]>>[0];

export interface CanvasHandle {
  /** Replaces the drawing and clears the undo history. Does not count as an edit. */
  show(scene: Scene): void;
  addFiles(files: BoardFile[]): void;
}

const WHITE = "#ffffff";
const night = () => matchMedia("(prefers-color-scheme: dark)");
const watchNight = (changed: () => void) => {
  const query = night();
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};

// An empty text box is not on the board yet. Excalidraw drops one on load, so a stored one could never be cleared.
const kept = (elements: Drawn) => elements.filter((e) => !e.isDeleted && !(e.type === "text" && !e.text.trim()));
/** Differs whenever something on the board does. Scrolling and selecting leave it alone. */
const markOf = (elements: Drawn, background: string) => `${hashElementsVersion(elements)} ${background}`;
// What is stored came from Excalidraw, and this fills in anything a newer version expects.
const elementsOf = (scene: Scene) => restoreElements(scene.elements as unknown as Drawn, null);

interface CanvasProps {
  /** Asked once the canvas starts, because the board may have been replaced while the canvas was loading. */
  initial: () => Scene;
  onReady: (canvas: CanvasHandle) => void;
  /** Only for real changes, with every image the canvas holds by ID. */
  onEdit: (scene: Scene, files: Record<string, BoardFile>) => void;
}

export default function BoardCanvas({ initial, onReady, onEdit }: CanvasProps) {
  const dark = useSyncExternalStore(watchNight, () => night().matches);
  const seen = useRef<string | null>(null);

  const ready = useCallback((api: Api) => onReady({
    show(scene) {
      const background = scene.background ?? WHITE;
      api.updateScene({ elements: elementsOf(scene), appState: { viewBackgroundColor: background }, captureUpdate: CaptureUpdateAction.NEVER });
      api.history.clear();
      seen.current = markOf(kept(api.getSceneElements()), background);
    },
    addFiles: (files) => api.addFiles(files as Parameters<Api["addFiles"]>[0]),
  }), [onReady]);

  const changed = useCallback<NonNullable<Props["onChange"]>>((all, { viewBackgroundColor: background }, files) => {
    const elements = kept(all);
    const mark = markOf(elements, background);
    // The first call only reports what was loaded.
    const edited = seen.current !== null && seen.current !== mark;
    seen.current = mark;
    // An image has no file until it has been read.
    if (edited) onEdit({ elements: elements.filter((e) => e.type !== "image" || e.fileId).map((e) => ({ ...e })), background }, files);
  }, [onEdit]);

  return (
    <Excalidraw
      initialData={() => {
        const scene = initial();
        return { elements: elementsOf(scene), appState: { viewBackgroundColor: scene.background ?? WHITE }, scrollToContent: true };
      }}
      excalidrawAPI={ready}
      onChange={changed}
      theme={dark ? "dark" : "light"}
      validateEmbeddable={false}
      autoFocus
    >
      <MainMenu>
        <MainMenu.DefaultItems.LoadScene />
        <MainMenu.DefaultItems.Export />
        <MainMenu.DefaultItems.SaveAsImage />
        <MainMenu.DefaultItems.ClearCanvas />
        <MainMenu.Separator />
        <MainMenu.DefaultItems.ChangeCanvasBackground />
        <MainMenu.DefaultItems.Help />
      </MainMenu>
    </Excalidraw>
  );
}
