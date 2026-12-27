import type { Action } from "@nodus/protocol";
import { snapshotLimit, snapshotTimeout } from "@nodus/protocol";
import { browser } from "wxt/browser";
import { page } from "./page";

type Request = {
  id: string;
  tab: number;
  expires: number;
  send: (text: string) => void;
  preview?: string;
  command?: Action;
  busy?: boolean;
};
export function approvals() {
  let shared: { id: string; tab: number } | undefined;
  let current: Request | undefined;
  let timer: ReturnType<typeof setTimeout>;
  const store = browser.storage.session;
  const badge = (text: string) => void browser.action.setBadgeText({ text });
  function finish(text = "") {
    const request = current;
    if (!request) return;
    current = undefined;
    clearTimeout(timer);
    badge("");
    void store.remove("readId");
    request.send(request.busy && !text ? "unknown" : text);
  }
  void store.remove("readId");
  badge("");
  browser.tabs.onRemoved.addListener((id) => {
    if (shared?.tab === id) shared = undefined;
    if (current?.tab === id) finish();
  });
  browser.tabs.onUpdated.addListener((id, change) => {
    if (
      change.status === "loading" ||
      change.url !== undefined ||
      change.discarded
    ) {
      if (shared?.tab === id) shared = undefined;
      if (current?.tab === id && !current.busy) finish();
    }
  });
  store.onChanged.addListener((change) => {
    if (change.box && change.box.oldValue !== change.box.newValue) {
      shared = undefined;
      finish();
    }
  });
  return {
    cancel(id?: string) {
      if (!id) shared = undefined;
      if (!id || id === current?.id) finish();
    },
    async begin(
      id: string,
      send: Request["send"],
      alive: () => boolean,
      command?: Action,
    ) {
      const { box } = await store.get("box");
      if (!alive() || current || typeof box !== "number") return send("");
      if (command && (shared?.id !== command.snapshotId || shared.tab !== box))
        return send("");
      shared = undefined;
      current = {
        id,
        tab: box,
        command,
        expires: Date.now() + snapshotTimeout,
        send,
      };
      timer = setTimeout(() => finish(), snapshotTimeout);
      badge("?");
      await store.set({ readId: command ? `action:${id}` : id });
    },
    async handle(id: string, action: string) {
      const req = current;
      if (
        !req ||
        req.busy ||
        id !== (req.command ? `action:${req.id}` : req.id)
      )
        throw new Error("This request expired.");
      if (action === "deny") {
        finish();
        return;
      }
      const tab = await browser.tabs.get(req.tab);
      const { box, relayEnabled } = await store.get(["box", "relayEnabled"]);
      if (
        !tab.active ||
        tab.windowId !== (await browser.windows.getLastFocused()).id ||
        box !== req.tab ||
        !relayEnabled
      )
        throw new Error("Open the boxed tab and click the Nodus toolbar icon.");
      if (req !== current || req.expires <= Date.now())
        throw new Error("Request canceled.");
      if (req.busy) throw new Error("Already executing.");
      if (action === "share" && req.preview && !req.command) {
        shared = { id: req.id, tab: req.tab };
        finish(req.preview);
        return;
      }
      const execute = action === "approve" && !!req.command && !!req.preview;
      if (action !== "preview" && !execute) throw new Error("Review first.");
      if (req.preview && !execute) return req.preview;
      req.busy = execute;
      try {
        const [frame] = await browser.scripting.executeScript({
          target: { tabId: req.tab, frameIds: [0] },
          func: page,
          args: [
            req.command?.snapshotId ?? req.id,
            snapshotLimit,
            req.command ?? null,
            execute,
          ],
        });
        if (current !== req) return;
        if (!frame?.result) {
          finish();
          throw new Error(
            "Page or target unavailable. Request a new snapshot.",
          );
        }
        if (execute) {
          finish("done");
          return;
        }
        req.preview ??= frame.result;
        return req.preview;
      } catch (error) {
        if (current === req) finish();
        throw error;
      }
    },
  };
}
