import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { withBrowser } from "./app.ts";
import { makeMcp } from "./mcp.ts";
import { Relay } from "./relay.ts";
import { authenticate } from "./trusted.ts";

const [, , mode, client, ...flags] = process.argv;
if (
  !["setup", "serve"].includes(mode) ||
  !["codex", "claude"].includes(client) ||
  flags.some((f) => f !== "--actions")
)
  throw new Error("Usage: pnpm setup:agent codex|claude [--actions]");
const actions = flags.includes("--actions");
const prefix = `nodus1-${client}-${actions ? "actions" : "read"}-`;
const dir = join(homedir(), ".config", "nodus");
const path = join(dir, `${client}.key`);
if (mode === "setup") {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const args =
    client === "codex"
      ? ["mcp", "add", "nodus"]
      : ["mcp", "add", "--scope", "user", "nodus"];
  const result = spawnSync(
    client,
    [
      ...args,
      "--",
      process.execPath,
      import.meta.filename,
      "serve",
      client,
      ...flags,
    ],
    { stdio: "inherit" },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(1);
  const key = prefix + randomBytes(32).toString("hex");
  const temp = path + "." + randomBytes(12).toString("hex");
  writeFileSync(temp, key, { mode: 0o600, flag: "wx" });
  renameSync(temp, path);
  console.log(
    "Paste this private key once into Nodus → Remember agent. Keep it out of chat. Restart your agent.\n",
    key,
  );
} else {
  const key = readFileSync(path, "utf8");
  if (
    !key.startsWith(prefix) ||
    !/^([a-f0-9]{64})$/.test(key.slice(prefix.length))
  )
    throw new Error("Run setup:agent again.");
  const relay = new Relay(true, actions);
  const app = withBrowser((socket) => authenticate(socket, relay, key));
  const port = Number(process.env.NODUS_PAIR_PORT ?? 8787);
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function bind() {
    if (stopped) return;
    try {
      await app.listen({ host: "127.0.0.1", port });
      relay.portBusy = false;
      if (stopped) await app.close();
    } catch (error) {
      if (stopped) return;
      if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
      if (!relay.portBusy)
        console.error(
          `Nodus is waiting for port ${port}. Close the other agent or standalone relay to free it.`,
        );
      relay.portBusy = true;
      timer = setTimeout(() => {
        void bind().catch((err) => {
          console.error(err);
          process.exit(1);
        });
      }, 2000);
    }
  }
  await bind();
  const server = makeMcp(relay, new AbortController().signal, true, actions);
  server.server.onclose = () => {
    stopped = true;
    clearTimeout(timer);
    void app.close();
  };
  process.stdin.once("end", () => void server.close());
  await server.connect(new StdioServerTransport());
}
