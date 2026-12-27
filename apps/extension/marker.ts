import { browser } from "wxt/browser";
import type { SessionView } from "./session";

type Marker = { tab: number; group?: number; title?: string };
const labels = {
  manual: ["Nodus · Boxed", "blue"],
  available: ["Nodus · Boxed", "blue"],
  running: ["Nodus · AI", "green"],
  paused: ["Nodus · Paused", "grey"],
  waiting: ["Nodus · Help", "orange"],
  completed: ["Nodus · Done", "purple"],
} as const;

export function initMarker() {
  const store = browser.storage.session;
  const tabs = browser.tabs;
  // A group is only a visual marker. It never determines the command target.
  async function owns(marker: Marker) {
    if (marker.group === undefined) return false;
    const members = await tabs.query({ groupId: marker.group });
    return (
      members.length === 1 &&
      members[0].id === marker.tab &&
      (await browser.tabGroups.get(marker.group)).title === marker.title
    );
  }

  // Both browsers accept null to inherit the global badge again.
  function badge(tabId: number, text: string | null) {
    return browser.action.setBadgeText({ tabId, text: text as string });
  }
  async function sync() {
    const state = await store.get(["box", "session", "boxMarker", "readId"]);
    const box = state.box;
    let marker = state.boxMarker as Marker | undefined;
    if (marker && marker.tab !== box) {
      try {
        if (await owns(marker)) await tabs.ungroup(marker.tab);
        await badge(marker.tab, null);
      } catch {
        // The tab or group may already be gone.
      }
      await store.remove("boxMarker");
      marker = undefined;
    }
    if (typeof box !== "number") return;
    const mode = (state.session as SessionView | undefined)?.mode ?? "manual";
    const [title, color] = labels[mode];
    if (!marker) {
      marker = { tab: box };
      try {
        const tab = await tabs.get(box);
        if (
          browser.tabGroups &&
          tabs.group &&
          !tab.pinned &&
          tab.groupId === -1
        ) {
          const group = await tabs.group({ tabIds: [box] });
          try {
            await browser.tabGroups.update(group, { title, color });
            marker = { tab: box, group, title };
          } catch {
            if ((await tabs.get(box)).groupId === group)
              await tabs.ungroup(box);
          }
        }
      } catch {
        // A browser can expose grouping but disallow it for this window.
      }
      await store.set({ boxMarker: marker });
    } else if (
      marker.group !== undefined &&
      marker.title !== title &&
      (await owns(marker))
    ) {
      await browser.tabGroups.update(marker.group, { title, color });
      await store.set({ boxMarker: { ...marker, title } });
    }
    if (marker.group === undefined) {
      await badge(
        box,
        !state.readId && (mode === "manual" || mode === "available")
          ? "BOX"
          : null,
      );
    }
  }
  let queue = Promise.resolve();
  function refresh() {
    queue = queue.then(sync).catch(() => {
      /* A visual marker must never block release. */
    });
  }
  store.onChanged.addListener((change) => {
    if (
      change.box ||
      change.readId ||
      (change.session?.oldValue as SessionView | undefined)?.mode !==
        (change.session?.newValue as SessionView | undefined)?.mode
    )
      refresh();
  });
  refresh();
}
