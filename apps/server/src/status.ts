import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";

const client = new Client({ name: "nodus-status", version: "0.0.1" });
try {
  await client.connect(
    new StreamableHTTPClientTransport(
      new URL(`http://127.0.0.1:${Number(process.env.PORT ?? 8787)}/mcp`),
    ),
  );
  const result = await client.callTool({
    name: "browser_status",
    arguments: {},
  });
  if (result.isError || !result.structuredContent)
    throw new Error("Invalid status response");
  console.log(
    z.object({ status: z.string() }).parse(result.structuredContent).status,
  );
} catch (error) {
  console.error(
    "Check the local Nodus server.",
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
} finally {
  await client.close();
}
