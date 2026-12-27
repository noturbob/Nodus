import { spawn } from "node:child_process";
import { randomInt } from "node:crypto";
import { once } from "node:events";
import { createInterface } from "node:readline/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";
import { createApp } from "./app.ts";

async function main() {
  const [, , client, ...flags] = process.argv;
  if (
    !["codex", "claude", "check"].includes(client) ||
    flags.some((flag) => flag !== "--actions")
  )
    throw new Error("Usage: pnpm pair <codex|claude|check> [--actions]");
  const app = createApp(undefined, flags.includes("--actions"));
  const port = Number(process.env.NODUS_PAIR_PORT ?? 8787);
  const address = await app.listen({ host: "127.0.0.1", port });
  console.log(`Local relay: ${address}`);
  const url = new URL("/mcp", address);
  const endpoint = new URL("/pair", address);
  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  let token: string | undefined;
  try {
    console.log(
      "Open Nodus, click Connect, then Pair an agent. Keep the code out of chat.",
    );
    const code = (await prompt.question("Eight-digit code: ")).trim();
    prompt.close();
    if (!/^\d{8}$/.test(code)) throw new Error("Expected eight digits.");
    const confirmation = randomInt(1000000).toString().padStart(6, "0");
    console.log(
      `Approve ${client} in Nodus only if the number matches: ${confirmation}`,
    );
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      redirect: "error",
      body: JSON.stringify({ code, client, confirmation }),
      signal: AbortSignal.timeout(65000),
    });
    if (!response.ok)
      throw new Error(
        "Pairing declined, disconnected or expired. Start again with a new code.",
      );
    token = z
      .object({ token: z.string().length(43) })
      .parse(await response.json()).token;
    const probe = new Client({ name: "nodus-pair", version: "1" });
    try {
      await probe.connect(
        new StreamableHTTPClientTransport(url, {
          requestInit: { headers: { Authorization: `Bearer ${token}` } },
        }),
      );
      const tools = await probe.listTools();
      if (!tools.tools.some((tool) => tool.name === "browser_snapshot"))
        throw new Error("Pairing lost. Reconnect and pair again.");
      console.log(`Connected to Nodus with ${tools.tools.length} tools.`);
    } finally {
      await probe.close();
    }
    if (client === "check") return;
    const args =
      client === "codex"
        ? [
            "-c",
            `mcp_servers.nodus.url="${url.href}"`,
            "-c",
            'mcp_servers.nodus.bearer_token_env_var="NODUS_SESSION_TOKEN"',
          ]
        : [
            "--mcp-config",
            JSON.stringify({
              mcpServers: {
                nodus: {
                  type: "http",
                  url: url.href,
                  // biome-ignore lint/suspicious/noTemplateCurlyInString: Claude Code expands this variable in the child process.
                  headers: { Authorization: "Bearer ${NODUS_SESSION_TOKEN}" },
                },
              },
            }),
          ];
    const child = spawn(client, args, {
      stdio: "inherit",
      env: { ...process.env, NODUS_SESSION_TOKEN: token },
    });
    const [exit] = await once(child, "exit");
    process.exitCode = exit ?? 1;
  } finally {
    prompt.close();
    if (token)
      await fetch(endpoint, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
        redirect: "error",
        signal: AbortSignal.timeout(2000),
      }).catch(() => {});
    await app.close();
  }
}
main().catch((error) => {
  const message =
    error.code === "EADDRINUSE"
      ? "The relay port is busy. Stop the existing relay before pairing."
      : error.name === "TimeoutError"
        ? "Pairing timed out."
        : error.message;
  console.error(message);
  process.exitCode = 1;
});
