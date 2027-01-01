import { expect, type Page } from "@playwright/test";

async function middle(p: Page) {
  const canvas = p.locator(".excalidraw canvas.interactive");
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** The button itself is an invisible input under its icon. */
const pick = (p: Page, tool: string) => p.getByTestId(`toolbar-${tool}`).click({ force: true });

/** One pen stroke in the middle of the board. */
export async function draw(p: Page) {
  const { x, y } = await middle(p);
  await pick(p, "freedraw");
  await p.mouse.move(x, y);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(x + i * 12, y + (i % 2) * 20);
  await p.mouse.up();
}

/** Pastes a small picture, as if a screenshot had been copied. */
export async function pasteImage(p: Page) {
  const { x, y } = await middle(p);
  // With the pen still selected, the click would leave a dot.
  await pick(p, "selection");
  await p.mouse.click(x - 60, y + 120);
  await p.evaluate(async () => {
    const canvas = new OffscreenCanvas(60, 40);
    const pen = canvas.getContext("2d")!;
    pen.fillStyle = "tomato";
    pen.fillRect(0, 0, 60, 40);
    const data = new DataTransfer();
    data.items.add(new File([await canvas.convertToBlob({ type: "image/png" })], "shot.png", { type: "image/png" }));
    document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
}

/** Whether the picture itself is drawn, and not only the grey box that stands in for it. */
export const pictureShown = (p: Page) => p.evaluate(() => {
  const canvas = document.querySelector<HTMLCanvasElement>(".excalidraw canvas.static")!;
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  // Tomato, as pasted above.
  for (let i = 0; i < data.length; i += 4) if (data[i] > 250 && Math.abs(data[i + 1] - 99) < 5 && Math.abs(data[i + 2] - 71) < 5) return true;
  return false;
});
