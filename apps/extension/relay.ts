import { heartbeatMs, relayProtocol, statusRequest } from "@nodus/protocol";
import { browser } from "wxt/browser";

export function initRelay() {
  const store = browser.storage.session;
  const alarm = "relay-recovery";
  let socket: WebSocket | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let enabled = false;
  const status = (relay: string) => void store.set({ relay });
  function connect() {
    if (!enabled || socket) return;
    clearTimeout(timer);
    status(failures ? "retrying" : "connecting");
    const ws = new WebSocket("ws://127.0.0.1:8787/relay", relayProtocol);
    socket = ws;
    function failed() {
      if (socket !== ws) return;
      socket = undefined;
      clearTimeout(timer);
      ws.close();
      status("retrying");
      const delay = Math.min(1000 * 2 ** failures++, 30000);
      timer = setTimeout(connect, delay);
    }
    timer = setTimeout(failed, 8000);
    let expected = "ready";
    ws.onclose = failed;
    ws.onmessage = ({ data }) => {
      if (socket !== ws) return;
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
      const old = socket;
      socket = undefined;
      old?.close();
      failures = 0;
      void browser.alarms.clear(alarm);
      status("offline");
    }
  }
  browser.alarms.onAlarm.addListener(({ name }) => {
    if (name === alarm) connect();
  });
  store.onChanged.addListener((changes) => {
    if (changes.relayEnabled) configure(changes.relayEnabled.newValue === true);
  });
  void store
    .get("relayEnabled")
    .then(({ relayEnabled }) => configure(relayEnabled === true));
}
