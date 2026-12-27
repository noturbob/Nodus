import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { relayProtocol } from "@nodus/protocol";
import WebSocket from "ws";
import { answer } from "../../extension/trust.ts";

test("stdio authenticates both peers, rejects replay and reconnects without HTTP tools", {
  timeout: 12000,
}, async (t) => {
  const home = await mkdtemp(join(tmpdir(), "nodus-agent-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const dir = join(home, ".config", "nodus");
  await mkdir(dir, { recursive: true });
  const key = "nodus1-codex-read-" + "a".repeat(64);
  await writeFile(join(dir, "codex.key"), key);
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const address = probe.address();
  assert(address && typeof address === "object");
  const port = address.port;
  await new Promise((resolve) => probe.close(resolve));
  const client = new Client({ name: "test", version: "1" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [join(import.meta.dirname, "agent.ts"), "serve", "codex"],
    env: { HOME: home, NODUS_PAIR_PORT: String(port) },
  });
  t.after(() => client.close());
  await client.connect(transport);
  const names = (await client.listTools()).tools.map((t) => t.name);
  assert(names.includes("browser_snapshot"));
  assert(!names.some((n) => n.includes("click")));
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/mcp`, { method: "POST" })).status,
    404,
  );
  let replay = "";
  for (const mode of ["wrong", "valid", "replay", "valid"]) {
    const socket = new WebSocket(
      `ws://127.0.0.1:${port}/relay`,
      relayProtocol,
      { origin: "chrome-extension://" + "a".repeat(32) },
    );
    t.after(() => socket.terminate());
    const [hello] = await once(socket, "message");
    const result = await answer(
      mode === "wrong" ? "wrong" : key,
      hello.toString().slice(10),
    );
    const closed = once(socket, "close");
    const messages: string[] = [];
    socket.on("message", (data) => messages.push(data.toString()));
    if (mode === "valid") {
      const ready = new Promise<void>((resolve) =>
        socket.on("message", (data) => {
          if (data.toString() === "ready") resolve();
        }),
      );
      socket.send(result.send);
      replay = result.send;
      await ready;
      assert.deepEqual(messages, [result.expect, "ready"]);
      socket.close();
    } else socket.send(mode === "wrong" ? result.send : replay);
    await closed;
    if (mode !== "valid") assert.deepEqual(messages, []);
  }
});

test("a busy port does not prevent discovery and recovers after release", {
  timeout: 12000,
}, async (t) => {
  const home = await mkdtemp(join(tmpdir(), "nodus-wait-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const dir = join(home, ".config", "nodus");
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, "codex.key"),
    "nodus1-codex-actions-" + "b".repeat(64),
  );
  const owner = createServer().listen(0, "127.0.0.1");
  t.after(() => {
    if (owner.listening) owner.close();
  });
  await once(owner, "listening");
  const addr = owner.address();
  assert(addr && typeof addr === "object");
  const client = new Client({ name: "waiting", version: "1" });
  t.after(() => client.close());
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [
        join(import.meta.dirname, "agent.ts"),
        "serve",
        "codex",
        "--actions",
      ],
      env: { HOME: home, NODUS_PAIR_PORT: String(addr.port) },
    }),
  );
  assert.equal((await client.listTools()).tools.length, 11);
  const status = async () =>
    (await client.callTool({ name: "browser_status", arguments: {} }))
      .structuredContent?.status;
  assert.equal(await status(), "port_busy");
  await new Promise((resolve) => owner.close(resolve));
  for (let i = 0; i < 40 && (await status()) === "port_busy"; i++)
    await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(await status(), "offline");
});
