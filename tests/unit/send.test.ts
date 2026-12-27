import { createECDH, randomBytes } from "node:crypto";
import { generateRequestDetails, generateVAPIDKeys } from "web-push";
import { expect, it } from "vitest";

it("builds an encrypted, signed push with generated keys", () => {
  const keys = generateVAPIDKeys();
  const device = createECDH("prime256v1");
  device.generateKeys();
  const r = generateRequestDetails(
    { endpoint: "https://push.example.com/abc", keys: { p256dh: device.getPublicKey("base64url"), auth: randomBytes(16).toString("base64url") } },
    JSON.stringify({ title: "Hi" }),
    { vapidDetails: { subject: "https://example.com", ...keys }, TTL: 60 },
  );
  expect(r.method).toBe("POST");
  expect(String(r.headers.Authorization)).toMatch(/^vapid t=/);
  expect(r.body?.length).toBeGreaterThan(20);
});
