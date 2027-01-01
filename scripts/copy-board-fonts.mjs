// Puts Excalidraw's fonts where this site serves them. Without them the whiteboard fetches them from esm.sh.
import { cpSync } from "node:fs";

cpSync("node_modules/@excalidraw/excalidraw/dist/prod/fonts", "public/excalidraw/fonts", { recursive: true });
