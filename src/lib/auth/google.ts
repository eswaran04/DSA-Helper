import * as oidc from "openid-client";
import type { Identity } from "@/db/accounts";
import { GOOGLE_ISSUER, type AuthConfig } from "./config";

export const CALLBACK_PATH = "/api/auth/google/callback";

/** What has to survive the trip to Google and back. */
export interface Trip {
  state: string;
  nonce: string;
  verifier: string;
  /** Set when the iPhone app started this login. */
  app?: string;
}

let known: { key: string; client: Promise<oidc.Configuration> } | undefined;

function client(c: AuthConfig): Promise<oidc.Configuration> {
  const key = `${c.issuer} ${c.clientId} ${c.clientSecret}`;
  if (known?.key === key) return known.client;
  const found = oidc.discovery(new URL(c.issuer), c.clientId, c.clientSecret, undefined, {
    execute: [
      // Checks Google's signature on the ID token as well as its contents.
      oidc.enableNonRepudiationChecks,
      ...(c.issuer === GOOGLE_ISSUER ? [] : [oidc.allowInsecureRequests]),
    ],
  });
  known = { key, client: found };
  // A failed lookup must not be remembered.
  found.catch(() => { if (known?.client === found) known = undefined; });
  return found;
}

export async function startLogin(c: AuthConfig): Promise<{ url: URL; trip: Trip }> {
  const trip = { state: oidc.randomState(), nonce: oidc.randomNonce(), verifier: oidc.randomPKCECodeVerifier() };
  const url = oidc.buildAuthorizationUrl(await client(c), {
    redirect_uri: c.appUrl + CALLBACK_PATH,
    scope: "openid email profile",
    state: trip.state,
    nonce: trip.nonce,
    code_challenge: await oidc.calculatePKCECodeChallenge(trip.verifier),
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return { url, trip };
}

/** Swaps Google's answer for a checked identity. Throws when anything does not match. */
export async function finishLogin(c: AuthConfig, search: string, trip: Trip): Promise<Identity> {
  const tokens = await oidc.authorizationCodeGrant(await client(c), new URL(c.appUrl + CALLBACK_PATH + search), {
    expectedState: trip.state, expectedNonce: trip.nonce, pkceCodeVerifier: trip.verifier, idTokenExpected: true,
  });
  const claims = tokens.claims()!;
  return {
    sub: claims.sub,
    email: typeof claims.email === "string" ? claims.email : "",
    // Google's own example sends this as text.
    emailVerified: (claims.email_verified === true || (claims.email_verified as unknown) === "true") && typeof claims.email === "string",
    name: typeof claims.name === "string" ? claims.name.slice(0, 200) : null,
  };
}
