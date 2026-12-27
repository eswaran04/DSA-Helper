// A stand-in for Google's login, used only by the browser tests. Whoever uses it can claim to be anyone.
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

export async function startFakeGoogle(port, { clientId, clientSecret }) {
  const issuer = `http://localhost:${port}`;
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "test", alg: "RS256", use: "sig" };
  const codes = new Map();

  const page = (q) => `<!doctype html><title>Stand-in Google</title><form action="/answer">
    ${["redirect_uri", "state", "nonce", "code_challenge"].map((k) => `<input type="hidden" name="${k}" value="${q.get(k)}">`).join("")}
    <label>Email <input name="email"></label>
    <label>Trick <select name="trick"><option value="">none</option><option>unverified</option><option>wrong nonce</option><option>wrong key</option></select></label>
    <button name="go" value="yes">Continue</button><button name="go" value="no">Cancel</button></form>`;

  async function token(body) {
    const code = codes.get(body.get("code"));
    codes.delete(body.get("code"));
    const proof = createHash("sha256").update(body.get("code_verifier") ?? "").digest("base64url");
    if (!code || proof !== code.code_challenge || body.get("redirect_uri") !== code.redirect_uri) return null;
    const key = code.trick === "wrong key" ? (await generateKeyPair("RS256")).privateKey : privateKey;
    const id_token = await new SignJWT({
      email: code.email, email_verified: code.trick !== "unverified", name: code.email.split("@")[0],
      nonce: code.trick === "wrong nonce" ? "other" : code.nonce,
    }).setProtectedHeader({ alg: "RS256", kid: "test" }).setIssuer(issuer).setAudience(clientId)
      .setSubject(`sub-${code.email}`).setIssuedAt().setExpirationTime("5m").sign(key);
    return { access_token: randomUUID(), token_type: "Bearer", expires_in: 300, id_token };
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, issuer);
    const json = (status, value) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
    if (url.pathname === "/.well-known/openid-configuration") {
      return json(200, {
        issuer, authorization_endpoint: `${issuer}/auth`, token_endpoint: `${issuer}/token`, jwks_uri: `${issuer}/keys`,
        response_types_supported: ["code"], subject_types_supported: ["public"], id_token_signing_alg_values_supported: ["RS256"],
        code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["client_secret_post", "client_secret_basic"],
      });
    }
    if (url.pathname === "/keys") return json(200, { keys: [jwk] });
    if (url.pathname === "/auth") return res.writeHead(200, { "content-type": "text/html" }).end(page(url.searchParams));
    if (url.pathname === "/answer") {
      const q = Object.fromEntries(url.searchParams);
      const back = new URL(q.redirect_uri);
      back.searchParams.set("state", q.state);
      if (q.go === "no") back.searchParams.set("error", "access_denied");
      else {
        const code = randomUUID();
        codes.set(code, q);
        back.searchParams.set("code", code);
      }
      return res.writeHead(302, { location: back.href }).end();
    }
    if (url.pathname === "/token" && req.method === "POST") {
      let text = "";
      for await (const part of req) text += part;
      const body = new URLSearchParams(text);
      if (body.get("client_id") !== clientId || body.get("client_secret") !== clientSecret) return json(401, { error: "invalid_client" });
      const answer = await token(body);
      return answer ? json(200, answer) : json(400, { error: "invalid_grant" });
    }
    return json(404, {});
  });
  await new Promise((done) => server.listen(port, done));
}
