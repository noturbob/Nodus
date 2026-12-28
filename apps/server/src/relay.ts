import { randomUUID } from "node:crypto";
import {
  type Action,
  actionResult,
  type BoxSignal,
  heartbeatMs,
  observedResult,
  signalReply,
  snapshotLimit,
  snapshotReply,
  snapshotTimeout,
  statusResponse,
} from "@nodus/protocol";
import type WebSocket from "ws";
import { Pairing } from "./pairing.ts";

export type Status =
  "port_busy" | "offline" | "multiple" | "timeout" | "boxed" | "idle";
export class Relay {
  portBusy = false;
  readonly pairing: Pairing;
  constructor(legacy = false, actions = false) {
    this.pairing = new Pairing(legacy, actions);
  }

  private clients = new Set<WebSocket>();
  get connected() {
    return this.clients.size === 1;
  }
  disconnect() {
    for (const client of this.clients) client.terminate();
    this.clients.clear();
    this.review?.finish();
    this.probe?.finish();
    this.pending?.finish("offline");
  }
  private pending?: {
    socket: WebSocket;
    id: string;
    finish: (state: Status) => void;
    result: Promise<Status>;
  };

  private probe?: Relay["review"];
  private review?: {
    socket: WebSocket;
    id: string;
    kind: "action" | "snapshot" | "box";
    observe: boolean;
    finish: (text?: string) => void;
  };
  async request(signal: AbortSignal, action?: Action | BoxSignal) {
    const slot = action === "status" ? "probe" : "review";
    if (signal.aborted || this.clients.size !== 1 || this[slot]) return;
    const [socket] = this.clients;
    const id = randomUUID();
    const { promise, resolve } = Promise.withResolvers<string | undefined>();
    const cancel = () => finish();
    const timer = setTimeout(cancel, slot === "probe" ? 3000 : snapshotTimeout);
    const finish = (text?: string) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      this[slot] = undefined;
      if (!text && socket.readyState === 1) socket.send(`cancel:${id}`);
      resolve(text);
    };
    const kind =
      typeof action === "string" ? "box" : action ? "action" : "snapshot";
    const observe =
      typeof action === "object" &&
      action.kind !== "fill" &&
      action.kind !== "press";
    this[slot] = { socket, id, finish, kind, observe };
    signal.addEventListener("abort", cancel, { once: true });
    socket.send(
      typeof action === "string"
        ? `box:${id}:${action}`
        : action
          ? `action:${id}:${JSON.stringify({ ...action, resultVersion: 2, ...(observe ? { observe: true } : {}) })}`
          : `snapshot:${id}`,
    );
    return promise;
  }

  attach(socket: WebSocket) {
    this.pairing.reset();
    this.clients.add(socket);
    this.review?.finish();
    this.probe?.finish();
    this.pending?.finish("multiple");
    const timer = setTimeout(() => socket.terminate(), heartbeatMs * 3);
    socket.on("close", () => {
      clearTimeout(timer);
      this.pairing.reset();
      this.clients.delete(socket);
      if (this.review?.socket === socket) this.review.finish();
      if (this.probe?.socket === socket) this.probe.finish();
      if (this.pending?.socket === socket) this.pending.finish("offline");
    });
    socket.on("message", (frame, binary) => {
      const text = binary ? "" : frame.toString();
      if (text.startsWith("pair:")) {
        this.pairing.handle(socket, text, this.clients.size === 1);
        return;
      }
      if (text === "ping") {
        timer.refresh();
        socket.send("pong");
        return;
      }
      const observed = observedResult.exec(text);
      if (observed) {
        if (
          this.review?.observe &&
          this.review.socket === socket &&
          this.review.id === observed[1] &&
          observed[2].length <= snapshotLimit
        )
          this.review.finish(observed[2]);
        return;
      }
      const result = actionResult.exec(text);
      const box = signalReply.exec(text);
      const reply = box ?? result ?? snapshotReply.exec(text);
      if (reply) {
        if (box && this.probe?.socket === socket && this.probe.id === box[1]) {
          this.probe.finish(box[2]);
          return;
        }
        if (
          this.review?.socket === socket &&
          reply[1] === this.review.id &&
          this.review.kind === (box ? "box" : result ? "action" : "snapshot")
        )
          this.review.finish(reply[2]);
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
    if (this.portBusy) return "port_busy";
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
