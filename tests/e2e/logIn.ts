import { expect, type Page } from "@playwright/test";

export const OWNER = "owner@example.com";

type Trick = "unverified" | "wrong nonce" | "wrong key";

/** Goes through the stand-in Google, without checking how it ends. */
export async function throughGoogle(p: Page, email: string, trick?: Trick) {
  await p.goto("/login");
  await p.getByRole("link", { name: "Continue with Google" }).click();
  await p.getByLabel("Email").fill(email);
  if (trick) await p.getByLabel("Trick").selectOption(trick);
  await p.getByRole("button", { name: "Continue" }).click();
}

export async function logIn(p: Page, email = OWNER) {
  await throughGoogle(p, email);
  await expect(p.getByRole("navigation")).toBeVisible();
}
