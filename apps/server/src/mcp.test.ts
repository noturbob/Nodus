import assert from "node:assert/strict";
import { once } from "node:events";
import { request } from "node:http";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { relayProtocol } from "@nodus/protocol";
import WebSocket from "ws";
import { createApp } from "./app.ts";

test("MCP discovers only status and queries one live extension", {
  timeout: 12000,
}, async (t) => {
  const app = createApp();
  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  const client = new Client({ name: "smoke", version: "1" });
  const sockets: WebSocket[] = [];
  t.after(async () => {
    for (const socket of sockets) socket.terminate();
    await client.close();
    await app.close();
  });
  const url = new URL("/mcp", address);
  for (const headers of [
    { origin: "https://example.com" },
    { host: "example.com" },
  ]) {
    const response = request(url, {
      method: "POST",
      headers: { host: url.host, ...headers },
    });
    response.end();
    const [res] = await once(response, "response");
    res.resume();
    assert.equal(res.statusCode, 403);
  }
  await client.connect(new StreamableHTTPClientTransport(url));
  assert.deepEqual(
    (await client.listTools()).tools.map((tool) => tool.name),
    ["browser_status"],
  );
  const status = async () =>
    (await client.callTool({ name: "browser_status", arguments: {} }))
      .structuredContent;
  assert.deepEqual(await status(), { status: "offline" });
  async function attach() {
    const socket = new WebSocket(
      `${address.replace("http:", "ws:")}/relay`,
      relayProtocol,
      { origin: `chrome-extension://${"a".repeat(32)}` },
    );
    sockets.push(socket);
    await once(socket, "message");
    return socket;
  }
  const first = await attach();
  for (const state of ["idle", "boxed"]) {
    const frame = once(first, "message");
    const result = status();
    const request = String((await frame)[0]);
    assert.match(request, /^status:[a-f0-9-]{36}$/);
    first.send(`${request}:${state}`);
    assert.deepEqual(await result, { status: state });
  }
  assert.deepEqual(await status(), { status: "timeout" });
  const second = await attach();
  assert.deepEqual(await status(), { status: "multiple" });
  second.close();
  await once(second, "close");
  const frame = once(first, "message");
  const pending = status();
  await frame;
  first.close();
  assert.deepEqual(await pending, { status: "offline" });
});
