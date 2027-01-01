"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { fetchBoard, fetchImage } from "@/lib/board/client";
import { SAVED, type SaveProblem, type SaverState } from "@/lib/board/saver";
import { imagesIn, type BoardFile, type Scene } from "@/lib/board/scene";
import { dropSession, resumeSession, startSession, type Session } from "@/lib/board/session";
import type { CanvasHandle } from "./BoardCanvas";
import { cameFromApp, leftBoard } from "./BoardLink";

interface Item {
  id: number;
  title: string;
  link: string | null;
  lesson: boolean;
}

const Notice = ({ children }: { children: ReactNode }) => <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">{children}</div>;

// Excalidraw is large and needs a window, so only this page loads it, and only in the browser.
const BoardCanvas = dynamic(() => import("./BoardCanvas"), { ssr: false, loading: () => <Notice><p className="text-muted">Opening the board</p></Notice> });

const STATUS = { saved: "Saved", saving: "Saving", notSaved: "Not saved" };
const NOT_LOADED = "This board did not load. Check your connection, then try again.";
const PROBLEMS: Record<Exclude<SaveProblem, "conflict">, string> = {
  failed: "Your changes are still here. Trying again.",
  tooBig: "This board is too big to save. Remove something, and it saves again.",
  loggedOut: "You are logged out. Log in again in another tab, then come back here.",
  gone: "This item was deleted, or you are logged in with another account.",
};

function Bar({ item, state, children }: { item: Item; state: SaverState | null; children?: ReactNode }) {
  const router = useRouter();
  const back = (e: MouseEvent) => {
    // Opens in a new tab, so this one stays.
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (state?.problem) {
      if (!confirm("Leave without saving? What you changed on this board will be lost.")) return e.preventDefault();
      dropSession(item.id);
    }
    if (!cameFromApp()) return;
    e.preventDefault();
    router.back();
  };
  return (
    <header className="border-b border-line bg-surface px-4 pt-[env(safe-area-inset-top)] text-sm">
      <div className="flex min-h-12 items-center gap-4">
        <Link href="/" className="btn-text shrink-0" onClick={back}>Back</Link>
        <h1 className="min-w-0 flex-1 truncate text-base font-bold">{item.title}</h1>
        {state && <p className={`shrink-0 font-medium ${state.problem ? "text-danger" : "text-muted"}`}>{STATUS[state.status]}</p>}
        {item.link && <a href={item.link} target="_blank" rel="noreferrer" className="btn-text shrink-0">Open {item.lesson ? "lesson" : "problem"}</a>}
      </div>
      {children}
    </header>
  );
}

function OpenBoard({ item, session }: { item: Item; session: Session }) {
  const router = useRouter();
  const state = useSyncExternalStore(session.subscribe, session.state, () => SAVED);
  const canvas = useRef<CanvasHandle | null>(null);
  const [notLoaded, setNotLoaded] = useState(false);
  const asking = useRef(new Set<string>());
  const [failed, setFailed] = useState<string[]>([]);
  const missing = failed.length > 0 && imagesIn(session.scene.elements).some((file) => failed.includes(file));

  /** Fetches the images the canvas does not hold yet, and adds each as it arrives. */
  const addImages = useCallback(() => {
    for (const file of imagesIn(session.scene.elements)) {
      if (session.files[file] || asking.current.has(file)) continue;
      asking.current.add(file);
      void fetchImage(item.id, file).then((image) => {
        asking.current.delete(file);
        setFailed((list) => [...list.filter((f) => f !== file), ...(image ? [] : [file])]);
        if (!image) return;
        session.hold({ [file]: image });
        canvas.current?.addFiles([image]);
      });
    }
  }, [item.id, session]);

  const ready = useCallback((handle: CanvasHandle) => {
    canvas.current = handle;
    handle.addFiles(Object.values(session.files));
    addImages();
  }, [addImages, session]);

  const scene = useCallback(() => session.scene, [session]);
  const edited = useCallback((scene: Scene, files: Record<string, BoardFile>) => session.edit(scene, files), [session]);

  const load = useCallback(async (have: string | null) => {
    const board = await fetchBoard(item.id, have);
    return typeof board === "string" ? null : board;
  }, [item.id]);

  useEffect(() => {
    const onShow = async () => {
      if (document.visibilityState !== "visible") return;
      addImages();
      const { saver } = session;
      if (saver.unsaved()) return saver.flush();
      const have = saver.version();
      const board = await load(have);
      // Something may have been drawn while this was on its way.
      if (!board || board.version === have || saver.unsaved() || saver.version() !== have) return;
      session.replace(board);
      canvas.current?.show(board);
      addImages();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("online", addImages);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("online", addImages);
    };
  }, [addImages, load, session]);

  useEffect(() => {
    const before = session.saver.version();
    return () => {
      canvas.current = null;
      leftBoard();
      session.saver.flush();
      // The page that is shown next may already have drawn its button for this board.
      void session.saver.settled().then(() => { if (session.saver.version() !== before) router.refresh(); });
    };
  }, [router, session]);

  const loadTheirs = async () => {
    const board = await load(null);
    setNotLoaded(!board);
    if (!board) return;
    session.replace(board);
    canvas.current?.show(board);
    addImages();
  };

  return (
    <>
      <Bar item={item} state={state}>
        {state.problem === "conflict" && (
          <div role="alertdialog" aria-labelledby="ask" aria-describedby="ask-more" className="border-t border-line py-3">
            <p id="ask" className="font-bold">This board was changed on another device.</p>
            <p id="ask-more" className="mt-0.5 text-muted">Loading the other one drops the changes you made here.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn btn-main" onClick={loadTheirs}>Load the other one</button>
              <button className="btn btn-quiet" onClick={() => session.saver.keepMine()}>Keep mine</button>
            </div>
            {notLoaded && <p role="alert" className="mt-2 text-danger">{NOT_LOADED}</p>}
          </div>
        )}
        {state.problem && state.problem !== "conflict" && <p role="alert" className="pb-3 text-danger">{PROBLEMS[state.problem]}</p>}
        {state.refused && <p role="alert" className="pb-3 text-danger">{state.refused}</p>}
        {missing && (
          <div className="flex flex-wrap items-center gap-x-3 pb-1">
            <p role="alert" className="text-danger">An image on this board did not load.</p>
            <button className="btn-text" onClick={addImages}>Try again</button>
          </div>
        )}
      </Bar>
      <div className="min-h-0 flex-1"><BoardCanvas initial={scene} onReady={ready} onEdit={edited} /></div>
    </>
  );
}

/** The whole screen for one item's board. */
export function Board({ item }: { item: Item }) {
  const [opened, setOpened] = useState<Session | "loggedOut" | "gone" | "failed" | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let left = false;
    void (async () => {
      const kept = await resumeSession(item.id);
      if (left) return;
      if (kept) return setOpened(kept);
      const board = await fetchBoard(item.id, null);
      if (left) return;
      if (typeof board === "string") setOpened(board === "same" ? "failed" : board);
      else setOpened(startSession(item.id, board));
    })();
    return () => { left = true; };
  }, [item.id, round]);

  const session = opened !== null && typeof opened === "object" ? opened : null;
  return (
    <div className="flex h-dvh flex-col bg-surface">
      {session ? <OpenBoard item={item} session={session} /> : (
        <>
          <Bar item={item} state={null} />
          {typeof opened === "string" ? (
            <Notice>
              <p role="alert">{opened === "failed" ? NOT_LOADED : PROBLEMS[opened]}</p>
              <button className="btn btn-main" onClick={() => { setOpened(null); setRound(round + 1); }}>Try again</button>
            </Notice>
          ) : <Notice><p className="text-muted">Opening the board</p></Notice>}
        </>
      )}
    </div>
  );
}
