import { describe, expect, it } from "vitest";
import { bearerToken } from "@/lib/auth/bearer";

const read = (authorization?: string) => bearerToken(new Request("https://x.com", { headers: authorization ? { authorization } : {} }));

describe("bearerToken", () => {
  it("reads the login an app sends", () => {
    expect(read("Bearer abc_-9")).toBe("abc_-9");
  });
  it("finds nothing when the header is missing or malformed", () => {
    for (const bad of [undefined, "abc", "Basic abc", "Bearer ", "Bearer a b"]) expect(read(bad)).toBeNull();
  });
});
