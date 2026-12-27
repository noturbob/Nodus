import { randomUUID } from "node:crypto";
import {
  heartbeatMs,
  snapshotReply,
  snapshotTimeout,
  statusResponse,
} from "@nodus/protocol";
import type WebSocket from "ws";

export type Status = "offline" | "multiple" | "timeout" | "boxed" | "idle";
export class Relay {
  private clients = new Set<WebSocket>();
  private pending?: {
    socket: WebSocket;
    id: string;
    finish: (state: Status) => void;
    result: Promise<Status>;
  };

  private read?: {
    socket: WebSocket;
    id: string;
    finish: (text?: string) => void;
  };
  async snapshot(signal: AbortSignal) {
    if (signal.aborted || this.clients.size !== 1 || this.read) return;
    const [socket] = this.clients;
    const id = randomUUID();
    const { promise, resolve } = Promise.withResolvers<string | undefined>();
    const cancel = () => finish();
    const timer = setTimeout(cancel, snapshotTimeout);
    const finish = (text?: string) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      this.read = undefined;
      if (!text && socket.readyState === 1) socket.send(`cancel:${id}`);
      resolve(text);
    };
    this.read = { socket, id, finish };
    signal.addEventListener("abort", cancel, { once: true });
    socket.send(`snapshot:${id}`);
    return promise;
  }

  attach(socket: WebSocket) {
    this.clients.add(socket);
    this.read?.finish();
    this.pending?.finish("multiple");
    const timer = setTimeout(() => socket.terminate(), heartbeatMs * 3);
    socket.on("close", () => {
      clearTimeout(timer);
      this.clients.delete(socket);
      if (this.read?.socket === socket) this.read.finish();
      if (this.pending?.socket === socket) this.pending.finish("offline");
    });
    socket.on("message", (frame, binary) => {
      const text = binary ? "" : frame.toString();
      if (text === "ping") {
        timer.refresh();
        socket.send("pong");
        return;
      }
      const reply = snapshotReply.exec(text);
      if (reply) {
        if (this.read?.socket === socket && reply[1] === this.read.id)
          this.read.finish(reply[2]);
        return;
      }
      const match = statusResponse.exec(text);
      if (!match) return socket.close(1008, "Unexpected frame");
      const active = this.pending;
      if (active?.socket === socket && match[1] === active.id)
        active.finish(match[2] === "boxed" ? "boxed" : "idle");
    });
    socket.send("ready");
  }

  async status(): Promise<Status> {
    if (!this.clients.size) return "offline";
    if (this.clients.size > 1) return "multiple";
    if (this.pending) return this.pending.result;
    const [socket] = this.clients;
    const id = randomUUID();
    const { promise, resolve } = Promise.withResolvers<Status>();
    const timer = setTimeout(() => finish("timeout"), 3000);
    const finish = (state: Status) => {
      clearTimeout(timer);
      this.pending = undefined;
      resolve(state);
    };
    this.pending = { socket, id, finish, result: promise };
    socket.send(`status:${id}`);
    return promise;
  }
}
