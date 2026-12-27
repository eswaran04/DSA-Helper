export const GOOGLE_ISSUER = "https://accounts.google.com";

export interface AuthConfig {
  /** The one address people use, with no slash at the end. */
  appUrl: string;
  clientId: string;
  clientSecret: string;
  ownerEmail: string;
  /** Signs the short-lived cookie that carries a login to Google and back. */
  secret: string;
  issuer: string;
}

type Env = Record<string, string | undefined>;

export function readAuthConfig(env: Env = process.env): AuthConfig {
  const need = (name: string) => {
    const value = env[name]?.trim();
    if (!value) throw new Error(`${name} is not set.`);
    return value;
  };
  const secret = need("SESSION_SECRET");
  if (secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters.");
  const test = env.TEST_OIDC_ISSUER;
  // A stand-in for Google would let anyone in, so it must never run on the real site.
  if (test && (env.VERCEL || !/^http:\/\/localhost:\d+$/.test(test))) throw new Error("TEST_OIDC_ISSUER is only for local tests.");
  return {
    appUrl: env.VERCEL ? need("APP_URL") : (env.APP_URL ?? "http://localhost:3000"),
    clientId: need("GOOGLE_CLIENT_ID"),
    clientSecret: need("GOOGLE_CLIENT_SECRET"),
    ownerEmail: need("OWNER_EMAIL"),
    secret,
    issuer: test ?? GOOGLE_ISSUER,
  };
}
