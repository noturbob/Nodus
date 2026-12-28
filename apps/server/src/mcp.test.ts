import assert from "node:assert/strict";
import { once } from "node:events";
import { request } from "node:http";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  actionOutcome,
  observedResult,
  relayProtocol,
  snapshotLimit,
} from "@nodus/protocol";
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

test("snapshot requires a bearer token and a matching one-shot response", {
  timeout: 8000,
}, async (t) => {
  const token = crypto.randomUUID();
  const app = createApp(token);
  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  const socket = new WebSocket(
    `${address.replace("http:", "ws:")}/relay`,
    relayProtocol,
    { origin: `chrome-extension://${"b".repeat(32)}` },
  );
  t.after(async () => {
    socket.terminate();
    await app.close();
  });
  await once(socket, "message");
  for (const auth of ["wrong", token]) {
    const client = new Client({ name: "preview", version: "1" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL("/mcp", address), {
        requestInit: { headers: { Authorization: `Bearer ${auth}` } },
      }),
    );
    const tools = (await client.listTools()).tools.map((x) => x.name);
    assert.equal(tools.includes("browser_snapshot"), auth === token);
    for (const name of ["box_request_help", "box_status", "box_complete"])
      assert.equal(tools.includes(name), auth === token);
    assert.equal(tools.includes("browser_click"), false);
    const read = () =>
      client.callTool({ name: "browser_snapshot", arguments: {} });
    if (auth === token) {
      for (const [name, signal, state] of [
        ["box_request_help", "captcha", "waiting"],
        ["box_status", "status", "waiting"],
        ["box_complete", "complete", "completed"],
      ]) {
        const frame = once(socket, "message");
        const call = client.callTool({
          name,
          arguments: signal === "captcha" ? { reason: signal } : {},
        });
        const [prefix, id, kind] = String((await frame)[0]).split(":");
        assert.equal(prefix, "box");
        assert.equal(kind, signal);
        socket.send(`snapshot:${id}:wrong`);
        socket.send(`box-result:${id}:${state}`);
        assert.deepEqual((await call).content, [{ type: "text", text: state }]);
      }
      const incoming = once(socket, "message");
      const result = read();
      const frame = String((await incoming)[0]);
      assert.match(frame, /^snapshot:[a-f0-9-]{36}$/);
      assert.equal((await read()).isError, true);
      socket.send(`snapshot:${crypto.randomUUID()}:stale`);
      socket.send(`${frame}:heading: Hello`);
      assert.deepEqual((await result).content, [
        { type: "text", text: "heading: Hello" },
      ]);
      const again = once(socket, "message");
      const denied = read();
      socket.send(`${String((await again)[0])}:`);
      assert.equal((await denied).isError, true);
    }
    await client.close();
  }
});

test("actions require opt-in, authorization, strict arguments and a matching result", {
  timeout: 8000,
}, async (t) => {
  const token = crypto.randomUUID();
  const app = createApp(token, true);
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
  await once(socket, "message");
  const client = new Client({ name: "actions", version: "1" });
  t.after(() => client.close());
  await client.connect(
    new StreamableHTTPClientTransport(new URL("/mcp", address), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  const snapshotId = crypto.randomUUID();
  for (const [name, ref] of [
    ["browser_click", "s1"],
    ["browser_jump", "#submit"],
    ["browser_jump", "s0"],
  ]) {
    const response = await client.callTool({
      name,
      arguments: { snapshotId, ref },
    });
    assert.equal(response.isError, true);
  }
  const click = { name: "browser_click", arguments: { snapshotId, ref: "e1" } };
  assert.equal(
    (
      await client.callTool({
        ...click,
        arguments: { ...click.arguments, tabId: 3 },
      })
    ).isError,
    true,
  );
  assert.equal(
    (
      await client.callTool({
        name: "browser_navigate",
        arguments: { snapshotId, url: "javascript:alert(1)" },
      })
    ).isError,
    true,
  );
  const frame = once(socket, "message");
  const result = client.callTool(click);
  const message = String((await frame)[0]);
  assert.match(message, /^action:/);
  const id = message.split(":")[1];
  assert.deepEqual(JSON.parse(message.slice(44)), {
    ...click.arguments,
    kind: "click",
    resultVersion: 2,
    observe: true,
  });
  socket.send(`snapshot:${id}:done`);
  const probeFrame = once(socket, "message");
  const probe = client.callTool({ name: "box_status", arguments: {} });
  const request = String((await probeFrame)[0]);
  assert.match(request, /^box:.*:status$/);
  socket.send(`box-result:${request.split(":")[1]}:manual`);
  assert.deepEqual((await probe).content, [{ type: "text", text: "manual" }]);
  socket.send(`result:${id}:blocked`);
  assert.equal((await result).isError, true);
});

test("action diagnostics require a negotiated version and preserve uncertain results", () => {
  for (const reason of [
    "denied",
    "stale",
    "paused",
    "handoff",
    "completed",
    "unsupported",
    "permission",
  ]) {
    assert.equal(actionOutcome(reason, undefined), "blocked");
    assert.equal(actionOutcome(reason, 2), reason);
  }
  assert.equal(actionOutcome("unknown", undefined), "unknown");
  assert.equal(actionOutcome("unknown", 2), "unknown");
  assert.equal(actionOutcome("arbitrary text", 2), "blocked");
});

test("action observations bind the new snapshot ID and limit payloads", () => {
  const id = crypto.randomUUID();
  const reply = (snapshotId: string, length: number) =>
    `observed:${id}:${("snapshotId: " + snapshotId + "\n").padEnd(length, "x")}`;
  assert(observedResult.test(reply(id, snapshotLimit)));
  assert(!observedResult.test(reply(id, snapshotLimit + 1)));
  assert(!observedResult.test(reply(crypto.randomUUID(), 100)));
});
