import websocket from "@fastify/websocket";
import { heartbeatMs, PROTOCOL_VERSION, relayProtocol } from "@nodus/protocol";
import Fastify from "fastify";

export function createApp() {
  const app = Fastify();
  app.get("/health", async () => ({
    status: "ok",
    protocolVersion: PROTOCOL_VERSION,
  }));
  app.register(websocket, { options: { maxPayload: 128 } });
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
      (socket) => {
        const timeout = setTimeout(() => socket.terminate(), heartbeatMs * 3);
        socket.on("close", () => clearTimeout(timeout));
        socket.on("message", (frame, binary) => {
          if (binary || frame.toString() !== "ping")
            return socket.close(1008, "Unexpected frame");
          timeout.refresh();
          socket.send("pong");
        });
        socket.send("ready");
      },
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
