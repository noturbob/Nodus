import { browser } from "wxt/browser";
import type { SessionView } from "./session";

const messages = {
  navigation:
    "The boxed page changed. Background access ended. Open Nodus to review the next request.",
  waiting: "Help needed. Open the boxed tab to take over.",
  completed: "Your agent reported completion. Open the boxed tab to review.",
  review: "A request needs your review. Open Nodus on the boxed tab.",
};

export function alerts() {
  const api = browser.notifications;
  let active:
    | { id: string; tab: number; kind: keyof typeof messages }
    | undefined;
  function clear() {
    if (active) void api?.clear(active.id).catch(() => {});
    active = undefined;
  }
  api?.onClicked.addListener(async (id) => {
    const target = active;
    if (!target || target.id !== id) return;
    const { box } = await browser.storage.session.get("box");
    if (active !== target || box !== target.tab) return;
    clear();
    try {
      const tab = await browser.tabs.update(target.tab, { active: true });
      if (tab) await browser.windows.update(tab.windowId, { focused: true });
    } catch {
      /* The tab closed while the notification was clicked. */
    }
  });
  return (mode: SessionView["mode"] | keyof typeof messages, tab?: number) => {
    if (
      !api ||
      !tab ||
      !(
        mode === "waiting" ||
        mode === "completed" ||
        mode === "review" ||
        mode === "navigation"
      )
    ) {
      clear();
      return;
    }
    if (active?.kind === mode && active.tab === tab) return;
    clear();
    const id = crypto.randomUUID();
    active = { id, tab, kind: mode };
    void api
      .create(id, {
        type: "basic",
        title: "Nodus",
        message: messages[mode],
        iconUrl: browser.runtime.getURL("/nodus.png"),
      })
      .then(() => {
        if (active?.id !== id) return api.clear(id);
      })
      .catch(() => {
        /* Badge and extension UI remain available. */
      });
  };
}
