import { snapshotLimit, snapshotTimeout } from "@nodus/protocol";
import { browser } from "wxt/browser";

// Runs in the isolated world of the top frame. Keep this function self-contained.
export function collect(limit: number) {
  if (!["http:", "https:"].includes(location.protocol)) return "";
  const lines: string[] = [];
  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        if (!(node instanceof Element)) return NodeFilter.FILTER_ACCEPT;
        if (
          node.matches(
            "script,style,noscript,template,iframe,object,embed,input,textarea,select,[contenteditable],[role=textbox],[hidden],[inert],[aria-hidden=true]",
          )
        )
          return NodeFilter.FILTER_REJECT;
        const style = getComputedStyle(node);
        return style.display === "none" ||
          style.visibility !== "visible" ||
          style.opacity === "0" ||
          style.contentVisibility === "hidden"
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    },
  );
  let length = 0;
  for (let i = 0; i < 12000 && length < limit; i++) {
    const node = walker.nextNode();
    if (!node) break;
    if (node.nodeType !== Node.TEXT_NODE) continue;
    const text = node.textContent?.slice(0, limit).replace(/\s+/g, " ").trim();
    const parent = node.parentElement;
    if (!text || !parent || parent.isContentEditable) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rect = range.getBoundingClientRect();
    if (!rect.width || !rect.height || rect.right < 0 || rect.bottom < 0)
      continue;
    const tag = parent.closest(
      "a,button,h1,h2,h3,h4,h5,h6,li,label,[role=button],[role=link]",
    );
    const role = tag?.matches("[role=button],[role=link]")
      ? tag.getAttribute("role")
      : tag?.localName;
    const line = role ? `[${role === "a" ? "link" : role}] ${text}` : text;
    lines.push(line);
    length += line.length + 1;
  }
  return lines.join("\n").slice(0, limit);
}

type Request = {
  id: string;
  tab: number;
  expires: number;
  send: (text: string) => void;
  preview?: string;
};
export function approvals() {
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
    request.send(text);
  }
  void store.remove("readId");
  badge("");
  browser.tabs.onRemoved.addListener((id) => {
    if (current?.tab === id) finish();
  });
  browser.tabs.onUpdated.addListener((id, change) => {
    if (
      current?.tab === id &&
      (change.status === "loading" ||
        change.url !== undefined ||
        change.discarded)
    )
      finish();
  });
  store.onChanged.addListener((change) => {
    if (change.box && change.box.oldValue !== change.box.newValue) finish();
  });
  return {
    cancel(id?: string) {
      if (!id || id === current?.id) finish();
    },
    async begin(id: string, send: Request["send"], alive: () => boolean) {
      const { box } = await store.get("box");
      if (!alive() || current || typeof box !== "number") return send("");
      current = { id, tab: box, expires: Date.now() + snapshotTimeout, send };
      timer = setTimeout(() => finish(), snapshotTimeout);
      badge("?");
      await store.set({ readId: id });
    },
    async handle(id: string, action: string) {
      const req = current;
      if (!req || id !== req.id) throw new Error("This request expired.");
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
      if (action === "preview") {
        const [frame] = await browser.scripting.executeScript({
          target: { tabId: req.tab, frameIds: [0] },
          func: collect,
          args: [snapshotLimit],
        });
        if (req !== current || !frame?.result)
          throw new Error(
            "No readable text. Open Nodus from the toolbar on a normal web page.",
          );
        req.preview ??= frame.result;
        return req.preview;
      }
      if (action === "share" && req.preview) finish(req.preview);
      else throw new Error("Preview the snapshot first.");
    },
  };
}
