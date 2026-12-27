export const keyFormat =
  /^nodus1-(?:(codex|claude)-(actions|read)-[a-f0-9]{64}|(hosted)-(actions|read)-[a-f0-9]{96})$/;
function hex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function answer(key: string, challenge: string) {
  const nonce = hex(crypto.getRandomValues(new Uint8Array(32)));
  const encoder = new TextEncoder();
  const secret = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  async function sign(role: string) {
    const data = encoder.encode(`nodus-v1:${role}:${challenge}:${nonce}`);
    return hex(new Uint8Array(await crypto.subtle.sign("HMAC", secret, data)));
  }
  return {
    send: `proof:${nonce}:${await sign("browser")}`,
    expect: `verified:${await sign("relay")}`,
  };
}

// The destination is pinned at build time. A setup key cannot redirect browser traffic.
export const hostedOrigin =
  typeof __NODUS_ORIGIN__ === "string" ? __NODUS_ORIGIN__ : "";
declare const __NODUS_ORIGIN__: string;
export function endpoint(key: string) {
  if (!key.startsWith("nodus1-hosted-")) return "ws://127.0.0.1:8787/relay";
  if (!hostedOrigin || !keyFormat.test(key)) return;
  return (
    hostedOrigin.replace(/^https:/, "wss:") + "/relay?id=" + key.slice(-96, -64)
  );
}
