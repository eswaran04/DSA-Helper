/** The login an app sends in its Authorization header, or null. Browsers use the cookie instead. */
export function bearerToken(request: Request): string | null {
  return /^Bearer ([\w-]+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? null;
}
