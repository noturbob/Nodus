import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import WebSocket from "ws";
import { createApp } from "./app.ts";

test("health reports protocol version", async (t) => {
  const app = createApp();
  t.after(() => app.close());
  const result = await app.inject("/health");
  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.json(), { status: "ok", protocolVersion: 1 });
});

test("relay accepts only extension heartbeats", async (t) => {
  const app = createApp();
  t.after(() => app.close());
  const url =
    (await app.listen({ host: "127.0.0.1", port: 0 })).replace("http:", "ws:") +
    "/relay";
  const origin = `chrome-extension://${"a".repeat(32)}`;
  for (const client of [
    new WebSocket(url, "nodus.v1", { origin: "https://example.org" }),
    new WebSocket(url, "nodus.v0", { origin }),
  ]) {
    await assert.rejects(once(client, "open"), /403/);
  }
  const socket = new WebSocket(url, "nodus.v1", { origin });
  t.after(() => socket.terminate());
  assert.equal(String((await once(socket, "message"))[0]), "ready");
  socket.send("ping");
  assert.equal(String((await once(socket, "message"))[0]), "pong");
  socket.send("browser_click");
  assert.equal((await once(socket, "close"))[0], 1008);
});

test("relay checks Firefox and Safari extension UUID origins", async (t) => {
  const app = createApp();
  const url =
    (await app.listen({ host: "127.0.0.1", port: 0 })).replace("http:", "ws:") +
    "/relay";
  t.after(() => app.close());
  for (const scheme of ["moz-extension", "safari-web-extension"]) {
    const origin = `${scheme}://ab831a73-52da-4318-bac3-36c2ed17ef35`;
    const socket = new WebSocket(url, "nodus.v1", { origin });
    assert.equal(String((await once(socket, "message"))[0]), "ready");
    socket.close();
    await once(socket, "close");
    const invalid = new WebSocket(url, "nodus.v1", {
      origin: `${origin}.example.org`,
    });
    await assert.rejects(once(invalid, "open"), /403/);
  }
});
