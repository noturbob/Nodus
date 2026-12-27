import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPair, SignJWT } from "jose";
import { cloud } from "./cloud.ts";
import { discovery, verifier } from "./oauth.ts";

test("OAuth discovery and scoped remote MCP with signed test access tokens", async (t) => {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const origin = "https://nodus.test",
    issuer = "https://login.test";
  const site = cloud(
    origin,
    ":memory:",
    verifier(origin, issuer, async () => publicKey, ["chat", "claude"]),
  );
  t.after(() => site.app.close());
  discovery(site.app, origin, issuer);
  site.enroll("alice", "claude", "Work", true);
  const headers = { host: "nodus.test" };
  const resource = origin + "/mcp";
  assert.equal(
    (
      await site.app.inject({
        url: "/.well-known/oauth-protected-resource/mcp",
        headers,
      })
    ).json().resource,
    resource,
  );
  async function call(overrides: Record<string, unknown> = {}, typ = "at+jwt") {
    const jwt = await new SignJWT({
      sub: "alice",
      aud: resource,
      iss: issuer,
      scope: "browser.read browser.actions",
      client_id: "claude",
      exp: Math.floor(Date.now() / 1000) + 300,
      ...overrides,
    })
      .setIssuedAt()
      .setProtectedHeader({ alg: "RS256", typ })
      .sign(privateKey);
    return site.app.inject({
      url: "/mcp",
      method: "POST",
      headers: {
        ...headers,
        authorization: "Bearer " + jwt,
        accept: "application/json, text/event-stream",
      },
      payload: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
  }
  assert.match((await call()).body, /browser_search/);
  assert.doesNotMatch(
    (await call({ scope: "browser.read" })).body,
    /browser_search/,
  );
  assert.equal((await call({ client_id: "chat" })).statusCode, 403);
  assert.equal((await call({}, "JWT")).statusCode, 401);
  for (const bad of [
    { aud: origin },
    { iss: "https://other.test" },
    { client_id: "unknown" },
    { exp: 1 },
    { scope: "browser.actions" },
  ]) {
    const response = await call(bad);
    assert.equal(response.statusCode, 401);
    assert.match(
      String(response.headers["www-authenticate"]),
      /resource_metadata/,
    );
  }
});
