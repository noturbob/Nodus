import {
  actionFrame,
  actionOutcome,
  type BoxSignal,
  heartbeatMs,
  parseAction,
  relayProtocol,
  signalFrame,
  snapshotRequest,
  statusRequest,
} from "@nodus/protocol";
import { browser } from "wxt/browser";
import type { approvals } from "./snapshot";
import { answer, endpoint } from "./trust";

export function initRelay(reads: ReturnType<typeof approvals>) {
  const store = browser.storage.session;
  const alarm = "relay-recovery";
  let socket: WebSocket | undefined;
  let pairingId: string | undefined;
  function resetPairing() {
    pairingId = undefined;
    void store.remove("pairing");
  }
  resetPairing();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let authenticated = false;
  let enabled = false;
  let key = "";
  let identity = "";
  let connection = "";
  function status(relay: string) {
    connection = relay === "online" && key ? crypto.randomUUID() : "";
    void store.set({ relay, connection });
  }
  function connect() {
    if (!enabled || socket) return;
    clearTimeout(timer);
    status(failures ? "retrying" : "connecting");
    const url = endpoint(key);
    if (!url) return status("unverified");
    const ws = new WebSocket(url, relayProtocol);
    socket = ws;
    function failed() {
      if (socket !== ws) return;
      socket = undefined;
      resetPairing();
      reads.interrupted();
      clearTimeout(timer);
      ws.close();
      status(
        key && !authenticated && ws.protocol === relayProtocol
          ? "unverified"
          : "retrying",
      );
      authenticated = false;
      const delay = Math.min(1000 * 2 ** failures++, 30000);
      timer = setTimeout(connect, delay);
    }
    timer = setTimeout(failed, 8000);
    let expected = "ready";
    let phase = key ? "challenge" : "ready";
    let proof = "";
    ws.onclose = failed;
    ws.onmessage = ({ data }) => {
      if (socket !== ws) return;
      if (phase === "challenge") {
        const challenge =
          typeof data === "string" && /^challenge:([a-f0-9]{64})$/.exec(data);
        if (!challenge) return failed();
        phase = "signing";
        void answer(key, challenge[1]).then((result) => {
          if (socket !== ws || ws.readyState !== WebSocket.OPEN) return;
          proof = result.expect;
          phase = "verify";
          ws.send(result.send);
        }, failed);
        return;
      }
      if (phase === "verify" && data === proof) {
        phase = "ready";
        return;
      }
      if (phase !== "ready") return failed();
      if (expected !== "ready" && typeof data === "string") {
        if (data.startsWith("pair:")) {
          if (key) return failed();
          try {
            const info = JSON.parse(data.slice(5));
            if (
              !["idle", "error", "code", "confirm", "paired"].includes(
                info.state,
              )
            )
              return failed();
            pairingId = info.state === "confirm" ? info.id : undefined;
            if (info.state === "idle") reads.cancel();
            void store.set({ pairing: info });
          } catch {
            failed();
          }
          return;
        }
        const signal = signalFrame.exec(data);
        if (signal) {
          const alive = () => socket === ws && ws.readyState === WebSocket.OPEN;
          void reads.signal(signal[2] as BoxSignal, alive).then((state) => {
            if (alive()) ws.send(`box-result:${signal[1]}:${state}`);
          }, failed);
          return;
        }
        const frame = actionFrame.exec(data);
        if (frame) {
          const command = parseAction(frame[2]);
          const version =
            command && "resultVersion" in command
              ? command.resultVersion
              : undefined;
          const alive = () => socket === ws && ws.readyState === WebSocket.OPEN;
          const send = (text: string) => {
            if (!alive()) return;
            if (
              version === 2 &&
              command?.observe === true &&
              text.startsWith(`snapshotId: ${frame[1]}\n`)
            ) {
              ws.send(`observed:${frame[1]}:${text}`);
              return;
            }
            ws.send(`result:${frame[1]}:${actionOutcome(text, version)}`);
          };
          if (!command || key.includes("-read-")) return send("");
          void reads.begin(frame[1], send, alive, command);
          return;
        }
        const snapshot = snapshotRequest.exec(data);
        if (snapshot) {
          const alive = () => socket === ws && ws.readyState === WebSocket.OPEN;
          void reads.begin(
            snapshot[1],
            (text) => {
              if (alive()) ws.send(`${data}:${text}`);
            },
            alive,
            undefined,
            !!key,
          );
          return;
        }
        if (data.startsWith("cancel:")) {
          reads.cancel(data.slice(7));
          return;
        }
      }
      const request = typeof data === "string" && statusRequest.exec(data);
      if (expected !== "ready" && request) {
        void store.get("box").then(({ box }) => {
          if (socket === ws && ws.readyState === WebSocket.OPEN)
            ws.send(
              `status:${request[1]}:${typeof box === "number" ? "boxed" : "idle"}`,
            );
        }, failed);
        return;
      }
      if (data !== expected || ws.protocol !== relayProtocol) return failed();
      clearTimeout(timer);
      if (expected === "ready") {
        failures = 0;
        reads.connected(identity);
        authenticated = true;
        status("online");
      }
      expected = "";
      timer = setTimeout(() => {
        if (ws.readyState !== WebSocket.OPEN) return failed();
        expected = "pong";
        ws.send("ping");
        timer = setTimeout(failed, 8000);
      }, heartbeatMs);
    };
  }
  function configure(value: boolean) {
    enabled = value;
    if (enabled) {
      void browser.alarms.create(alarm, { periodInMinutes: 1 });
      connect();
    } else {
      clearTimeout(timer);
      authenticated = false;
      const old = socket;
      socket = undefined;
      resetPairing();
      reads.cancel();
      old?.close();
      failures = 0;
      void browser.alarms.clear(alarm);
      status("offline");
    }
  }
  self.addEventListener("online", () => connect());
  browser.alarms.onAlarm.addListener(({ name }) => {
    if (name === alarm) connect();
  });
  const local = browser.storage.local;
  let revision = 0;
  async function restore() {
    const id = ++revision;
    const { agentKey, autoConnect } = await local.get([
      "agentKey",
      "autoConnect",
    ]);
    const { relayEnabled } = await store.get("relayEnabled");
    if (id !== revision) return;
    const next = typeof agentKey === "string" ? agentKey : "";
    await reads.ready;
    if (id !== revision) return;
    if (next !== key) {
      if (key || socket) configure(false);
      const fingerprint = next
        ? Array.from(
            new Uint8Array(
              await crypto.subtle.digest(
                "SHA-256",
                new TextEncoder().encode(next),
              ),
            ),
          ).join(".")
        : "";
      if (id !== revision) return;
      identity = fingerprint;
      key = next;
    }
    if (relayEnabled === undefined && key && autoConnect === true) {
      await store.set({ relayEnabled: true });
    } else configure(relayEnabled === true);
  }
  local.onChanged.addListener((changes) => {
    if (changes.agentKey) void restore();
  });
  store.onChanged.addListener((changes) => {
    if (changes.relayEnabled) void restore();
  });
  void restore();

  return {
    verified: (id: string) =>
      !!id &&
      id === connection &&
      enabled &&
      authenticated &&
      socket?.readyState === WebSocket.OPEN,
    pair(operation: string, id?: string) {
      if (operation === "retry" && enabled && !authenticated) {
        configure(false);
        configure(true);
        return;
      }
      if (!enabled || !authenticated || socket?.readyState !== WebSocket.OPEN)
        throw new Error("Connect to the relay first.");
      if (operation === "approve" && (!id || pairingId !== id))
        throw new Error("This pairing request expired.");
      if (operation === "revoke") reads.cancel();
      socket.send(
        operation === "approve" ? `pair:approve:${id}` : `pair:${operation}`,
      );
    },
  };
}
