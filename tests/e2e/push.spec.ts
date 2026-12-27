import { expect, test } from "@playwright/test";
import { logIn } from "./logIn";

// The default headless browser always refuses notifications; the full one does not.
test.use({ channel: "chromium" });

test("the service worker shows a delivered push", async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ permissions: ["notifications"] });
  const p = await ctx.newPage();
  await logIn(p);
  await p.goto("/settings");
  await expect(p.getByRole("button", { name: "Turn on for this device" })).toBeVisible();
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));

  // Records what the browser accepted. Its own list of open notifications sometimes comes back empty on a Mac.
  const worker = ctx.serviceWorkers()[0];
  await worker.evaluate(() => {
    const scope = self as unknown as { registration: ServiceWorkerRegistration; shown: string[] };
    const show = scope.registration.showNotification.bind(scope.registration);
    scope.shown = [];
    scope.registration.showNotification = async (title, options) => {
      await show(title, options);
      scope.shown.push(`${title} ${options?.body}`);
    };
  });

  const cdp = await ctx.newCDPSession(p);
  const found = new Promise<string>((done) => {
    cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => e.registrations[0] && done(e.registrations[0].registrationId));
  });
  await cdp.send("ServiceWorker.enable");
  await cdp.send("ServiceWorker.deliverPushMessage", {
    origin: baseURL!, registrationId: await found,
    data: JSON.stringify({ title: "Your 5-day streak is still open", body: "10 minutes keeps it.", tag: "risk", url: "/" }),
  });
  const shown = () => worker.evaluate(() => (self as unknown as { shown: string[] }).shown);
  await expect.poll(shown).toEqual(["Your 5-day streak is still open 10 minutes keeps it."]);
  await ctx.close();
});
