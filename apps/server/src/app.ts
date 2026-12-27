import websocket from "@fastify/websocket";
import { PROTOCOL_VERSION, relayProtocol } from "@nodus/protocol";
import Fastify from "fastify";
import { registerMcp } from "./mcp.ts";
import { Relay } from "./relay.ts";

export function createApp(token?: string, actions = false) {
  const app = Fastify();
  const relay = new Relay();
  registerMcp(app, relay, token, actions);
  app.get("/health", async () => ({
    status: "ok",
    protocolVersion: PROTOCOL_VERSION,
  }));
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
      (socket) => relay.attach(socket),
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
