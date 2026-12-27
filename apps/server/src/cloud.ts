import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import Fastify from "fastify";
import { withBrowser } from "./app.ts";
import { makeMcp } from "./mcp.ts";
import { Relay } from "./relay.ts";
import { authenticate } from "./trusted.ts";

export type Identity = {
  subject: string;
  client: string;
  actions: boolean;
  expires: number;
};
type Device = {
  id: string;
  subject: string;
  client: string;
  key: string;
  name: string;
  created: number;
};

// One browser and one OAuth client per subject. Rotation closes all old connections.
export function cloud(
  origin: string,
  file: string,
  verify: (token: string) => Promise<Identity>,
  issuer = "",
) {
  if (
    new URL(origin).protocol !== "https:" ||
    new URL(origin).origin !== origin
  )
    throw new Error("Expected a public HTTPS origin");
  const db = new DatabaseSync(file);
  db.exec(
    "CREATE TABLE IF NOT EXISTS device (subject TEXT PRIMARY KEY, id TEXT UNIQUE, client TEXT, key TEXT, name TEXT, created INTEGER)",
  );
  db.exec(
    "CREATE TABLE IF NOT EXISTS deployment (id INTEGER PRIMARY KEY, origin TEXT, issuer TEXT)",
  );
  db.prepare("INSERT OR IGNORE INTO deployment VALUES(1,?,?)").run(
    origin,
    issuer,
  );
  if (
    !db
      .prepare("SELECT id FROM deployment WHERE id=1 AND origin=? AND issuer=?")
      .get(origin, issuer)
  ) {
    db.close();
    throw new Error("Database belongs to a different deployment");
  }
  const active = new Map<string, Relay>();
  const app = Fastify({ bodyLimit: 65536 });
  function get(subject: string) {
    return db.prepare("SELECT * FROM device WHERE subject=?").get(subject) as
      | Device
      | undefined;
  }
  function revoke(subject: string) {
    const record = get(subject);
    if (!record) return;
    db.prepare("DELETE FROM device WHERE subject=?").run(subject);
    active.get(record.id)?.disconnect();
    active.delete(record.id);
  }
  function enroll(
    subject: string,
    client: string,
    name: string,
    actions: boolean,
  ) {
    revoke(subject);
    const id = randomBytes(16).toString("hex");
    const key = `nodus1-hosted-${actions ? "actions" : "read"}-${id}${randomBytes(32).toString("hex")}`;
    db.prepare("INSERT INTO device VALUES(?,?,?,?,?,?)").run(
      subject,
      id,
      client,
      key,
      name,
      Date.now(),
    );
    return key;
  }
  function device(subject: string) {
    const row = get(subject);
    if (!row) return null;
    return {
      name: row.name,
      created: row.created,
      client: row.client,
      actions: row.key.startsWith("nodus1-hosted-actions-"),
      online: !!active.get(row.id)?.connected,
    };
  }
  app.addHook("onClose", async () => db.close());
  app.addHook("onRequest", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    if (req.headers.host !== new URL(origin).host)
      return reply.code(400).send();
  });
  app.get("/health", async () => ({ status: "ok" }));
  app.post("/mcp", async (req, reply) => {
    const reject = () =>
      reply
        .header(
          "WWW-Authenticate",
          `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`,
        )
        .code(401)
        .send();
    const token = /^Bearer ([^ ]{1,8192})$/i.exec(
      req.headers.authorization ?? "",
    )?.[1];
    if (!token || (req.headers.origin && req.headers.origin !== origin))
      return reject();
    const user = await verify(token).catch(() => undefined);
    if (!user || !(user.expires > Date.now())) return reject();
    const row = get(user.subject);
    if (!row || row.client !== user.client) return reply.code(403).send();
    const relay = active.get(row.id) ?? new Relay(true);
    const abort = new AbortController();
    const lifetime = AbortSignal.any([
      abort.signal,
      AbortSignal.timeout(
        Math.max(1, Math.min(60000, user.expires - Date.now())),
      ),
    ]);
    const server = makeMcp(
      relay,
      lifetime,
      true,
      user.actions && row.key.startsWith("nodus1-hosted-actions-"),
    );
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    reply.hijack();
    reply.raw.setHeader("Cache-Control", "no-store");
    reply.raw.once("close", () => {
      abort.abort();
      void server.close();
    });
    await transport.handleRequest(req.raw, reply.raw, req.body);
  });
  app.route({
    method: ["GET", "DELETE"],
    url: "/mcp",
    handler: (_, reply) => reply.header("Allow", "POST").code(405).send(),
  });
  withBrowser((socket, url) => {
    const id = /^\/relay\?id=([a-f0-9]{32})$/.exec(url)?.[1];
    if (!id) return socket.close(1008);
    const row = db.prepare("SELECT * FROM device WHERE id=?").get(id) as
      | Device
      | undefined;
    if (!row) return socket.close(1008);
    authenticate(
      socket,
      () => {
        if (get(row.subject)?.id !== id || active.has(id))
          return socket.close(1008);
        const relay = new Relay(true);
        active.set(id, relay);
        socket.once("close", () => {
          if (active.get(id) === relay) active.delete(id);
        });
        relay.attach(socket);
      },
      row.key,
    );
  }, app);
  return { app, enroll, revoke, device };
}
