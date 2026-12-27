import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { initMarker } from "../marker";
import { initRelay } from "../relay";
import { approvals } from "../snapshot";

export default defineBackground(() => {
  const reads = approvals();
  initMarker();
  const { pair, verified } = initRelay(reads);
  const store = browser.storage.session;
  let queue = reads.ready;
  function enqueue(job: () => Promise<void>) {
    const next = queue.then(job);
    queue = next.catch(() => {});
    return next;
  }
  browser.tabs.onRemoved.addListener((id) => {
    void enqueue(async () => {
      if ((await store.get("box")).box === id) await store.remove("box");
    });
  });
  browser.runtime.onMessage.addListener((msg, sender, reply) => {
    if (
      sender.id !== browser.runtime.id ||
      !sender.url?.startsWith(browser.runtime.getURL("/"))
    )
      return;
    if (["preview", "share", "deny", "approve"].includes(msg.action)) {
      reads.handle(msg.readId, msg.action).then(
        (text) => reply({ text }),
        (err) => reply({ error: err.message }),
      );
      return true;
    }
    enqueue(async () => {
      if (
        msg.action === "pair" &&
        ["start", "approve", "revoke", "retry"].includes(msg.operation)
      ) {
        pair(msg.operation, msg.requestId);
        return;
      }
      const { box } = await store.get("box");
      if (msg.action === "direct") {
        if (typeof box !== "number" || msg.id !== box)
          throw new Error("Select the tab again.");
        await reads.direct(
          box,
          () => verified(msg.connection),
          msg.acrossSites === true,
        );
        return;
      }
      if (["enable", "pause", "resume", "stop"].includes(msg.action)) {
        if (typeof box !== "number" || msg.id !== box)
          throw new Error("Tab selection changed.");
        reads.control(msg.action, box, msg.code, msg.query);
        if (msg.action === "stop") {
          await browser.storage.local.set({ autoConnect: false });
          await store.set({ relayEnabled: false });
          await store.remove("box");
        }
        return;
      }
      if (msg.action === "release") {
        if (box === msg.id) await store.remove("box");
        return;
      }
      if (box !== undefined) throw new Error("A tab is already selected.");
      let id: number | undefined;
      if (msg.action === "new") {
        id = (
          await browser.tabs.create({
            url: "https://google.com/",
            active: false,
            windowId: msg.windowId,
          })
        ).id;
      } else if (msg.action === "current") {
        const tab = await browser.tabs.get(msg.id);
        if (!tab.active || tab.windowId !== msg.windowId)
          throw new Error("The active tab changed. Try again.");
        id = tab.id;
      }
      if (id === undefined) throw new Error("No tab available.");
      await store.set({ box: id });
    }).then(
      () => reply({}),
      (error) => reply({ error: error.message }),
    );
    return true;
  });
});
