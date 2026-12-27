import { randomBytes, randomInt, randomUUID } from "node:crypto";
import type WebSocket from "ws";
import { z } from "zod";

export const claimSchema = z.strictObject({
  code: z.string().regex(/^\d{8}$/),
  client: z.enum(["codex", "claude", "check"]),
  confirmation: z.string().regex(/^\d{6}$/),
});
type Claim = z.infer<typeof claimSchema>;
type Pending = { id: string; resolve: (value?: string) => void };
type Device = {
  socket: WebSocket;
  id: string;
  expires: number;
  code?: string;
  pending?: Pending;
  token?: string;
  attempts: number;
  abort: AbortController;
};

export class Pairing {
  private device?: Device;
  private timer?: ReturnType<typeof setTimeout>;
  private legacy: boolean;
  private actions: boolean;
  constructor(legacy: boolean, actions: boolean) {
    this.legacy = legacy;
    this.actions = actions;
  }
  private send(socket: WebSocket, state: object) {
    if (socket.readyState === 1) socket.send(`pair:${JSON.stringify(state)}`);
  }
  private schedule(d: Device, ms: number) {
    clearTimeout(this.timer);
    d.expires = Date.now() + ms;
    this.timer = setTimeout(() => this.reset(), ms);
  }
  reset() {
    const d = this.device;
    if (!d) return;
    this.device = undefined;
    clearTimeout(this.timer);
    d.abort.abort();
    d.pending?.resolve();
    this.send(d.socket, { state: "idle" });
  }
  private active() {
    if (this.device && Date.now() >= this.device.expires) this.reset();
    return this.device;
  }
  access(header?: string) {
    const d = this.active();
    if (d?.token && header === `Bearer ${d.token}`) return d.abort.signal;
  }
  revoke(header?: string) {
    if (this.access(header)) this.reset();
  }
  handle(socket: WebSocket, frame: string, alone: boolean) {
    const d = this.active();
    if (frame === "pair:start") {
      if (this.legacy || !alone) {
        this.send(socket, {
          state: "error",
          message: this.legacy
            ? "Manual token configured. Restart the server without NODUS_MCP_TOKEN to pair."
            : "Connect just one browser to pair.",
        });
        return;
      }
      if (d) return;
      const code = randomInt(100000000).toString().padStart(8, "0");
      const device: Device = {
        socket,
        id: randomUUID(),
        expires: 0,
        code,
        attempts: 0,
        abort: new AbortController(),
      };
      this.device = device;
      this.schedule(device, 300000);
      this.send(socket, {
        state: "code",
        code,
        expires: device.expires,
        device: device.id,
      });
      return;
    }
    if (!d || d.socket !== socket) return;
    if (frame === "pair:revoke") {
      this.reset();
      return;
    }
    if (!d.pending || frame !== `pair:approve:${d.pending.id}`) return;
    const pending = d.pending;
    d.pending = undefined;
    d.token = randomBytes(32).toString("base64url");
    this.schedule(d, 30 * 60000);
    this.send(socket, {
      state: "paired",
      device: d.id,
      expires: d.expires,
      actions: this.actions,
    });
    pending.resolve(d.token);
  }
  async claim(input: Claim, signal: AbortSignal) {
    const d = this.active();
    if (!d?.code || signal.aborted) return;
    if (d.code !== input.code) {
      if (++d.attempts >= 5) this.reset();
      return;
    }
    d.code = undefined;
    const id = randomUUID();
    const cancel = () => {
      if (d.pending?.id === id) this.reset();
    };
    signal.addEventListener("abort", cancel, { once: true });
    try {
      return await new Promise<string | undefined>((resolve) => {
        d.pending = { id, resolve };
        this.schedule(d, Math.min(60000, d.expires - Date.now()));
        this.send(d.socket, {
          state: "confirm",
          id,
          client: input.client,
          confirmation: input.confirmation,
          expires: d.expires,
          actions: this.actions,
        });
      });
    } finally {
      signal.removeEventListener("abort", cancel);
    }
  }
}
