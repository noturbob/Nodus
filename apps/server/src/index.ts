import { createApp } from "./app.ts";

const address = await createApp(process.env.NODUS_MCP_TOKEN).listen({
  host: "127.0.0.1",
  port: Number(process.env.PORT ?? 8787),
});
console.info("Nodus listening at", address);
