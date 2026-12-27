import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { relayProtocol } from "@nodus/protocol";
import WebSocket from "ws";
import { createApp } from "./app.ts";
import { Pairing } from "./pairing.ts";

test("codes and active credentials expire", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const pairing = new Pairing(false, false);
  let message = { code: "", id: "" };
  const ws = {
    readyState: 1,
    send: (frame: string) => {
      message = JSON.parse(frame.slice(5));
    },
  } as unknown as WebSocket;
  const start = () => {
    pairing.handle(ws, "pair:start", true);
    return message.code;
  };
  const claim = (code: string) =>
    pairing.claim(
      { client: "check", code, confirmation: "123456" },
      new AbortController().signal,
    );
  const expired = start();
  t.mock.timers.tick(300000);
  assert.equal(await claim(expired), undefined);
  const code = start();
  for (let i = 0; i < 5; i++)
    await claim(code === "00000000" ? "11111111" : "00000000");
  assert.equal(await claim(code), undefined);
  const result = claim(start());
  pairing.handle(ws, `pair:approve:${message.id}`, true);
  const signal = pairing.access(`Bearer ${await result}`);
  assert.ok(signal);
  t.mock.timers.tick(1800000);
  assert.ok(signal.aborted);
});

test("pairing requires explicit approval and revokes pending MCP calls", {
  timeout: 8000,
}, async (t) => {
  const app = createApp();
  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  const socket = new WebSocket(
    `${address.replace("http:", "ws:")}/relay`,
    relayProtocol,
    { origin: `chrome-extension://${"a".repeat(32)}` },
  );
  t.after(async () => {
    socket.terminate();
    await app.close();
  });
  const next = async () => String((await once(socket, "message"))[0]);
  await next();
  socket.send("pair:start");
  const { code } = JSON.parse((await next()).slice(5));
  const claim = (headers = {}) =>
    fetch(`${address}/pair`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ code, confirmation: "123456", client: "check" }),
    });
  assert.equal((await claim({ origin: "https://example.com" })).status, 403);
  const response = claim();
  const prompt = JSON.parse((await next()).slice(5));
  assert.equal(prompt.confirmation, "123456");
  assert.equal((await claim()).status, 403);
  socket.send(`pair:approve:${prompt.id}`);
  assert.equal(JSON.parse((await next()).slice(5)).state, "paired");
  const { token } = await (await response).json();
  assert.ok(token);
  const call = async (method: string, params = {}) =>
    (
      await (
        await fetch(`${address}/mcp`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        })
      ).json()
    ).result;
  assert.ok((await call("tools/list")).tools.length > 1);
  const pending = call("tools/call", {
    name: "browser_snapshot",
    arguments: {},
  });
  assert.match(await next(), /^snapshot:/);
  socket.send("pair:revoke");
  assert.equal((await pending).isError, true);
  assert.equal((await call("tools/list")).tools.length, 1);
});
