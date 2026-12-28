import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { relayProtocol } from "@nodus/protocol";
import WebSocket from "ws";

for (const name of ["check", "codex", "claude"])
  test(`pair ${name} discovers tools, revokes and keeps credentials out of arguments`, {
    skip: process.platform === "win32" && name !== "check",
    timeout: 12000,
  }, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "nodus-cli-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    if (name !== "check")
      await writeFile(
        join(dir, name),
        `#!/usr/bin/env node
const token=process.env.NODUS_SESSION_TOKEN;
const args=process.argv.slice(2).join(" ");
if(!token||args.includes(token)||!args.includes("NODUS_SESSION_TOKEN")||!args.includes("127.0.0.1:"))process.exit(2);
`,
        { mode: 0o700 },
      );
    const child = spawn(
      process.execPath,
      [fileURLToPath(new URL("./pair.ts", import.meta.url)), name, "--actions"],
      {
        env: {
          ...process.env,
          PATH: dir + delimiter + process.env.PATH,
          NODUS_PAIR_PORT: "0",
        },
      },
    );
    t.after(() => child.kill());
    const done = once(child, "exit");
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    while (!output.includes("Eight-digit code"))
      await once(child.stdout, "data");
    const url = output.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    assert.ok(url);
    const socket = new WebSocket(
      `${url.replace("http:", "ws:")}/relay`,
      relayProtocol,
      { origin: `chrome-extension://${"c".repeat(32)}` },
    );
    t.after(() => socket.terminate());
    const next = async () => String((await once(socket, "message"))[0]);
    assert.equal(await next(), "ready");
    socket.send("pair:start");
    const { code } = JSON.parse((await next()).slice(5));
    const prompt = next();
    child.stdin.write(`${code}\n`);
    const request = JSON.parse((await prompt).slice(5));
    assert.equal(request.client, name);
    socket.send(`pair:approve:${request.id}`);
    assert.equal(JSON.parse((await next()).slice(5)).state, "paired");
    assert.equal(JSON.parse((await next()).slice(5)).state, "idle");
    assert.equal((await done)[0], 0);
    assert.ok(output.includes(request.confirmation));
    assert.match(output, /13 tools/);
    assert.doesNotMatch(output, /[A-Za-z0-9_-]{43}/);
  });
