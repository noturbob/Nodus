import { PROTOCOL_VERSION } from "@nodus/protocol";
import Fastify from "fastify";

export function createApp() {
  const app = Fastify();
  app.get("/health", async () => ({
    status: "ok",
    protocolVersion: PROTOCOL_VERSION,
  }));
  return app;
}
