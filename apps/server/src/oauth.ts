import type { FastifyInstance } from "fastify";
import { type JWTVerifyGetKey, jwtVerify } from "jose";

export function discovery(
  app: FastifyInstance,
  origin: string,
  issuer: string,
) {
  const metadata = {
    resource: origin + "/mcp",
    resource_name: "Nodus",
    authorization_servers: [issuer],
    scopes_supported: ["browser.read", "browser.actions"],
    bearer_methods_supported: ["header"],
  };
  for (const path of [
    "/.well-known/oauth-protected-resource",
    "/.well-known/oauth-protected-resource/mcp",
  ]) {
    app.get(path, async () => metadata);
  }
}

export function verifier(
  origin: string,
  issuer: string,
  keys: JWTVerifyGetKey,
  clients: string[],
) {
  return async (token: string) => {
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience: origin + "/mcp",
      algorithms: ["RS256", "ES256"],
      typ: "at+jwt",
      requiredClaims: ["exp", "sub", "iat", "client_id", "scope"],
    });
    const client = payload.client_id;
    const scopes =
      typeof payload.scope === "string" ? payload.scope.split(" ") : [];
    if (
      typeof client !== "string" ||
      !clients.includes(client) ||
      !scopes.includes("browser.read") ||
      !payload.sub ||
      !payload.exp
    )
      throw new Error("Invalid account or scope");
    return {
      client,
      subject: payload.sub,
      expires: payload.exp * 1000,
      actions: scopes.includes("browser.actions"),
    };
  };
}
