import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPair, SignJWT } from "jose";
import * as oidc from "openid-client";
import { accounts } from "./accounts.ts";
import { cloud } from "./cloud.ts";

test("dashboard login binds state, session and origin to device changes", async (t) => {
  const issuer = "https://login.test";
  const origin = "https://relay.test";
  const site = cloud(origin, ":memory:", async () => {
    throw new Error();
  });
  const { app } = site;
  t.after(() => app.close());
  const config = new oidc.Configuration(
    {
      issuer,
      authorization_endpoint: issuer + "/authorize",
      token_endpoint: issuer + "/token",
    },
    "dashboard",
    "test-secret",
  );
  accounts(site, origin, config, { ChatGPT: "chat" });
  const headers = { host: "relay.test" };
  assert.equal(
    (await app.inject({ url: "/account", headers })).statusCode,
    401,
  );
  const login = await app.inject({ url: "/account/login", headers });
  const auth = new URL(String(login.headers.location));
  assert.equal(auth.searchParams.get("code_challenge_method"), "S256");
  const cookie = String(login.headers["set-cookie"]).split(";")[0];
  const url =
    "/account/callback?code=fake&state=" + auth.searchParams.get("state");
  const { privateKey } = await generateKeyPair("RS256");
  const idToken = await new SignJWT({ nonce: auth.searchParams.get("nonce") })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(issuer)
    .setSubject("alice")
    .setAudience("dashboard")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);
  config[oidc.customFetch] = async () =>
    Response.json({
      token_type: "Bearer",
      access_token: "example",
      id_token: idToken,
    });
  const callback = await app.inject({ url, headers: { ...headers, cookie } });
  assert.equal(callback.statusCode, 302);
  assert.equal(
    (await app.inject({ url, headers: { ...headers, cookie } })).statusCode,
    403,
  );
  const session = callback.cookies.find((c) => c.name === "__Host-session");
  assert(session?.secure && session.httpOnly);
  const post = (op: string, from = origin) =>
    app.inject({
      url: "/account",
      method: "POST",
      headers: {
        ...headers,
        cookie: "__Host-session=" + session.value,
        origin: from,
      },
      payload: { op, client: "chat", actions: false, name: "Firefox" },
    });
  assert.equal((await post("enroll", "https://evil.test")).statusCode, 403);
  assert.match((await post("enroll")).json().key, /^nodus1-hosted-read-/);
  assert.equal((await post("enroll")).statusCode, 409);
  assert.equal((await post("revoke")).statusCode, 200);
  assert.equal(site.device("alice"), null);
  await post("logout");
  assert.equal((await post("enroll")).statusCode, 401);
});
