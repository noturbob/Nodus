import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { relayProtocol } from "@nodus/protocol";
import WebSocket from "ws";
import { answer } from "../../extension/trust.ts";
import { cloud } from "./cloud.ts";

test("hosted requests isolate accounts, devices, scopes and clients", {
  timeout: 7000,
}, async (t) => {
  const site = cloud("https://relay.test", ":memory:", async (token) => ({
    subject: token === "other" ? "bob" : "alice",
    client: token === "wrong" ? "other" : "chat",
    actions: token === "write",
    expires: Date.now() + 30000,
  }));
  const { app } = site;
  t.after(() => app.close());
  const url = await app.listen({ host: "127.0.0.1", port: 0 });
  const call = (token: string) =>
    app.inject({
      method: "POST",
      url: "/mcp",
      headers: {
        host: "relay.test",
        authorization: "Bearer " + token,
        accept: "application/json, text/event-stream",
      },
      payload: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
  assert.equal((await call("")).statusCode, 401);
  const key = site.enroll("alice", "chat", "Firefox", true);
  assert.equal((await call("wrong")).statusCode, 403);
  assert.equal((await call("other")).statusCode, 403);
  assert.doesNotMatch((await call("read")).body, /browser_click/);
  assert.match((await call("write")).body, /browser_click/);
  const ws = new WebSocket(
    url.replace("http", "ws") + "/relay?id=" + key.slice(-96, -64),
    relayProtocol,
    {
      headers: { host: "relay.test" },
      origin: "chrome-extension://" + "a".repeat(32),
    },
  );
  const [hello] = await once(ws, "message");
  const proof = await answer(key, String(hello).slice(10));
  const ready = new Promise<void>((resolve) =>
    ws.on("message", (d) => {
      if (String(d) === "ready") resolve();
    }),
  );
  ws.send(proof.send);
  await ready;
  assert.equal(site.device("alice")?.online, true);
  assert.equal(site.device("bob"), null);
  const request = () =>
    app
      .inject({
        method: "POST",
        url: "/mcp",
        headers: {
          host: "relay.test",
          authorization: "Bearer read",
          accept: "application/json, text/event-stream",
        },
        payload: {
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "browser_snapshot", arguments: {} },
        },
      })
      .then((res) => res.json().result);
  const received = once(ws, "message");
  const reading = request();
  const [snapshot] = await received;
  assert.match(String(snapshot), /^snapshot:/);
  ws.send(String(snapshot) + ":fixture text");
  assert.equal((await reading).content[0].text, "fixture text");
  const incoming = once(ws, "message");
  const interrupted = request();
  await incoming;
  const closed = once(ws, "close");
  site.revoke("alice");
  await closed;
  assert.equal((await interrupted).isError, true);
  assert.equal((await call("write")).statusCode, 403);
});
