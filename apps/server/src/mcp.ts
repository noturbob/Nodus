import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Relay } from "./relay.ts";

export function registerMcp(app: FastifyInstance, relay: Relay) {
  app.post("/mcp", { bodyLimit: 65536 }, async (req, reply) => {
    // This preview is for local native clients only. No browser-origin requests.
    if (
      req.headers.origin !== undefined ||
      req.headers.host !== `127.0.0.1:${req.socket.localPort}`
    )
      return reply.code(403).send();
    const server = new McpServer({ name: "nodus", version: "0.0.1" });
    server.registerTool(
      "browser_status",
      {
        description:
          "Check the local Nodus extension. idle means no tab selected, boxed means one tab selected. If multiple browsers are connected, disconnect all but one. No page content or control is available.",
        inputSchema: {},
        outputSchema: {
          status: z.enum(["offline", "idle", "boxed", "multiple", "timeout"]),
        },
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async () => {
        const status = await relay.status();
        return {
          content: [{ type: "text", text: status }],
          structuredContent: { status },
        };
      },
    );
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    reply.hijack();
    reply.raw.once("close", () => void server.close());
    await transport.handleRequest(req.raw, reply.raw, req.body);
  });
  app.route({
    method: ["GET", "DELETE"],
    url: "/mcp",
    handler: (_, reply) => reply.header("Allow", "POST").code(405).send(),
  });
}
