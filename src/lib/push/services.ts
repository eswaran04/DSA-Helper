const SERVICES = ["fcm.googleapis.com", "push.services.mozilla.com", "push.apple.com", "notify.windows.com"];

/** The server sends requests to this address, so only browsers' own push services are allowed. */
export function isPushService(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname, port, username } = new URL(address);
  return protocol === "https:" && !port && !username && SERVICES.some((s) => hostname === s || hostname.endsWith(`.${s}`));
}
