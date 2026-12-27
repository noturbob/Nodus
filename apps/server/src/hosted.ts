import { createRemoteJWKSet } from "jose";
import * as oidc from "openid-client";
import { accounts } from "./accounts.ts";
import { cloud } from "./cloud.ts";
import { discovery, verifier } from "./oauth.ts";

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}
process.umask(0o077);
const origin = required("NODUS_ORIGIN");
const issuer = required("OIDC_ISSUER");
const clients: Record<string, string> = {};
if (process.env.CHATGPT_CLIENT_ID)
  clients.ChatGPT = required("CHATGPT_CLIENT_ID");
if (process.env.CLAUDE_CLIENT_ID) clients.Claude = required("CLAUDE_CLIENT_ID");
const ids = Object.values(clients);
const dashboard = required("OIDC_CLIENT_ID");
if (!ids.length || new Set([...ids, dashboard]).size !== ids.length + 1)
  throw new Error("Configure distinct dashboard and agent client IDs");
const config = await oidc.discovery(
  new URL(issuer),
  dashboard,
  required("OIDC_CLIENT_SECRET"),
);
const metadata = config.serverMetadata();
if (metadata.issuer !== issuer || !metadata.jwks_uri?.startsWith("https://"))
  throw new Error("Check issuer and JWKS endpoint");
const keys = createRemoteJWKSet(new URL(metadata.jwks_uri));
const site = cloud(
  origin,
  required("NODUS_DATABASE"),
  verifier(origin, issuer, keys, ids),
  issuer,
);
accounts(site, origin, config, clients);
discovery(site.app, origin, issuer);
await site.app.listen({
  host: "127.0.0.1",
  port: Number(process.env.PORT ?? 8790),
});
console.info("Hosted service ready behind HTTPS proxy", origin);
