import { expect, type Page } from "@playwright/test";

export async function logIn(p: Page) {
  await p.goto("/");
  await p.getByLabel("Passphrase").fill("e2e-passphrase");
  await p.getByRole("button", { name: "Log in" }).click();
  await expect(p.getByRole("navigation")).toBeVisible();
}
