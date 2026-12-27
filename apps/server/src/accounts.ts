import { randomBytes } from "node:crypto";
import type { FastifyRequest } from "fastify";
import * as oidc from "openid-client";
import { z } from "zod";
import type { cloud } from "./cloud.ts";

export function accounts(
  site: ReturnType<typeof cloud>,
  origin: string,
  config: oidc.Configuration,
  clients: Record<string, string>,
) {
  const { app } = site;
  const sessions = new Map<string, { subject: string; until: number }>();
  const pending = new Map<
    string,
    { verifier: string; nonce: string; until: number }
  >();
  const random = () => randomBytes(32).toString("hex");
  const cookie = (name: string, value: string, ttl: number) =>
    `__Host-${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${ttl}`;
  const read = (req: FastifyRequest, name: string) =>
    req.headers.cookie
      ?.split(/;\s*/)
      .find((v) => v.startsWith("__Host-" + name + "="))
      ?.split("=")[1] ?? "";
  const callback = origin + "/account/callback";
  const timer = setInterval(() => {
    for (const map of [pending, sessions])
      for (const [id, item] of map)
        if (item.until <= Date.now()) map.delete(id);
  }, 60000).unref();
  app.addHook("onClose", async () => {
    clearInterval(timer);
  });
  app.get("/account/login", async (_, reply) => {
    if (pending.size >= 1000) return reply.code(429).send();
    const verifier = oidc.randomPKCECodeVerifier();
    const nonce = oidc.randomNonce();
    const state = oidc.randomState();
    const dest = oidc.buildAuthorizationUrl(config, {
      redirect_uri: callback,
      scope: "openid",
      state,
      nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: "S256",
    });
    pending.set(state, { verifier, nonce, until: Date.now() + 300000 });
    return reply
      .header("Set-Cookie", cookie("flow", state, 300))
      .redirect(dest.href);
  });
  app.get("/account/callback", async (req, reply) => {
    const state = read(req, "flow");
    const flow = pending.get(state);
    pending.delete(state);
    if (!flow || flow.until <= Date.now()) return reply.code(403).send();
    const url = new URL(callback);
    url.search = new URL(req.url, origin).search;
    const tokens = await oidc
      .authorizationCodeGrant(config, url, {
        expectedState: state,
        expectedNonce: flow.nonce,
        pkceCodeVerifier: flow.verifier,
        idTokenExpected: true,
      })
      .catch(() => null);
    const subject = tokens?.claims()?.sub;
    if (!subject) return reply.code(403).send();
    const id = random();
    sessions.delete(read(req, "session"));
    sessions.set(id, { subject, until: Date.now() + 3600000 });
    return reply
      .header("Set-Cookie", [
        cookie("flow", "", 0),
        cookie("session", id, 3600),
      ])
      .redirect("/");
  });
  app.route({
    method: ["GET", "POST"],
    url: "/account",
    handler: async (req, reply) => {
      const id = read(req, "session");
      const session = sessions.get(id);
      if (!session || session.until <= Date.now())
        return reply.code(401).send();
      const { subject } = session;
      if (req.method === "GET")
        return { device: site.device(subject), clients };
      if (
        req.headers.origin !== origin ||
        req.headers["content-type"] !== "application/json"
      )
        return reply.code(403).send();
      const parsed = z
        .discriminatedUnion("op", [
          z.object({
            op: z.literal("enroll"),
            name: z.string().trim().min(1).max(50),
            client: z.string(),
            actions: z.boolean(),
          }),
          z.object({ op: z.literal("logout") }),
          z.object({ op: z.literal("revoke") }),
        ])
        .safeParse(req.body);
      if (!parsed.success) return reply.code(400).send();
      const data = parsed.data;
      if (data.op === "logout") {
        sessions.delete(id);
        return reply.header("Set-Cookie", cookie("session", "", 0)).send({});
      }
      if (data.op === "revoke") {
        site.revoke(subject);
        return {};
      }
      if (!Object.values(clients).includes(data.client) || site.device(subject))
        return reply.code(409).send();
      return {
        key: site.enroll(subject, data.client, data.name, data.actions),
      };
    },
  });
}
