import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type WebSocket from "ws";
import type { Relay } from "./relay.ts";

// Both peers contribute a fresh nonce. Bind each proof to its direction.
export function authenticate(
  socket: WebSocket,
  relay: Relay | (() => void),
  key: string,
) {
  const challenge = randomBytes(32).toString("hex");
  const timer = setTimeout(() => socket.terminate(), 7500);
  socket.once("close", () => clearTimeout(timer));
  socket.once("message", (frame, binary) => {
    const match =
      !binary && /^proof:([a-f0-9]{64}):([a-f0-9]{64})$/.exec(frame.toString());
    if (!match) return socket.close(1008);
    const proof = (role: string) =>
      createHmac("sha256", key)
        .update(`nodus-v1:${role}:${challenge}:${match[1]}`)
        .digest();
    if (!timingSafeEqual(proof("browser"), Buffer.from(match[2], "hex")))
      return socket.close(1008);
    clearTimeout(timer);
    socket.send(`verified:${proof("relay").toString("hex")}`);
    if (typeof relay === "function") relay();
    else relay.attach(socket);
  });
  socket.send(`challenge:${challenge}`);
}
