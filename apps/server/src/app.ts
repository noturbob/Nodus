import websocket from "@fastify/websocket";
import { PROTOCOL_VERSION, relayProtocol } from "@nodus/protocol";
import Fastify from "fastify";
import type WebSocket from "ws";
import { registerMcp } from "./mcp.ts";
import { claimSchema } from "./pairing.ts";
import { Relay } from "./relay.ts";

export function createApp(token?: string, actions = false) {
  const app = Fastify();
  const relay = new Relay(!!token, actions);
  app.post("/pair", { bodyLimit: 512 }, async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    if (
      req.headers.origin !== undefined ||
      req.headers.host !== `127.0.0.1:${req.socket.localPort}`
    )
      return reply.code(403).send();
    const claim = claimSchema.safeParse(req.body);
    if (!claim.success) return reply.code(400).send();
    const abort = new AbortController();
    reply.raw.once("close", () => abort.abort());
    const key = await relay.pairing.claim(claim.data, abort.signal);
    if (!key) return reply.code(403).send();
    return { token: key };
  });
  app.delete("/pair", async (req, reply) => {
    if (
      req.headers.origin !== undefined ||
      req.headers.host !== `127.0.0.1:${req.socket.localPort}`
    )
      return reply.code(403).send();
    relay.pairing.revoke(req.headers.authorization);
    return reply.code(204).send();
  });
  registerMcp(app, relay, token, actions);
  app.get("/health", async () => ({
    status: "ok",
    protocolVersion: PROTOCOL_VERSION,
  }));
  return withBrowser((socket) => relay.attach(socket), app);
}

export function withBrowser(
  attach: (socket: WebSocket, url: string) => void,
  app = Fastify(),
) {
  app.register(websocket, { options: { maxPayload: 65536 } });
  app.register(async (routes) => {
    routes.get(
      "/relay",
      {
        websocket: true,
        preValidation: async (req, reply) => {
          if (
            !isExtensionOrigin(req.headers.origin) ||
            req.headers["sec-websocket-protocol"] !== relayProtocol
          )
            return reply.code(403).send();
        },
      },
      (socket, req) => attach(socket, req.url),
    );
  });
  return app;
}

function isExtensionOrigin(origin = "") {
  return (
    /^chrome-extension:\/\/[a-p]{32}$/.test(origin) ||
    /^(moz-extension|safari-web-extension):\/\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(
      origin,
    )
  );
}
