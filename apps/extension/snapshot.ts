import type { Action, BoxSignal } from "@nodus/protocol";
import { snapshotLimit, snapshotTimeout } from "@nodus/protocol";
import { browser } from "wxt/browser";
import { alerts } from "./alerts";
import { page } from "./page";
import { type SessionView, session } from "./session";
import { accessHint, missingHost, webOrigin } from "./sites";
import { hostedOrigin } from "./trust";

function scripting() {
  const fallback = (globalThis as { chrome?: typeof browser }).chrome;
  for (const api of [browser, fallback]) {
    if (typeof api?.scripting?.executeScript === "function")
      return api.scripting;
  }
  const manifest = browser.runtime.getManifest();
  const reason = manifest.permissions?.includes("scripting")
    ? "Page scripting is unavailable. Remove the temporary add-on and load the newly built manifest again."
    : "This build lacks scripting permission. Rebuild and install the correct browser version.";
  throw new Error(`Nodus ${manifest.version} · ${reason}`);
}

type Request = {
  id: string;
  tab: number;
  expires: number;
  send: (text: string) => void;
  preview?: string;
  origin?: string;
  command?: Action;
  busy?: boolean;
  remembered: boolean;
};
export function approvals() {
  let shared: { id: string; tab: number } | undefined;
  let current: Request | undefined;
  let revision = 0;
  let owner = "";
  let arming: number | undefined;
  let timer: ReturnType<typeof setTimeout>;
  const store = browser.storage.session;
  const badge = (text: string) => void browser.action.setBadgeText({ text });
  const notify = alerts();
  const activity = session(
    (view) => {
      const savedAccess =
        owner &&
        view.origin &&
        (view.mode === "running" || view.mode === "paused")
          ? {
              owner,
              origin: view.origin,
              paused: view.mode === "paused",
              tab: activity.tab,
            }
          : null;
      void store.set({ session: view, savedAccess });
      if (!current) {
        const marks = {
          running: "ON",
          paused: "II",
          waiting: "!",
          completed: "✓",
          available: "",
          manual: "",
        };
        badge(marks[view.mode]);
        notify(view.mode, activity.tab);
      }
    },
    () => {
      shared = undefined;
      finish();
    },
  );
  function finish(text = "") {
    const request = current;
    if (!request) return;
    current = undefined;
    notify("manual");
    clearTimeout(timer);
    badge(activity.current?.paused ? "II" : activity.current ? "ON" : "");
    void store.remove("readId");
    request.send(request.busy && !text ? "unknown" : text);
  }
  void store.remove("readId");
  // Reauthenticate the remembered device before restoring a suspended worker.
  type SavedAccess = {
    tab: number;
    owner: string;
    origin: string;
    paused: boolean;
  };
  let pendingRestore: SavedAccess | undefined;
  const ready = store
    .get(["box", "session", "savedAccess", "relayEnabled"])
    .then(({ box, session, savedAccess, relayEnabled }) => {
      const hold = (session as SessionView | undefined)?.hold;
      if (hold && hold.tab === box) activity.signal(hold.tab, hold.reason);
      else if (
        savedAccess &&
        relayEnabled &&
        typeof box === "number" &&
        (savedAccess as { tab: number }).tab === box
      )
        pendingRestore = savedAccess as SavedAccess;
      else activity.publish("Manual review");
    });
  browser.tabs.onRemoved.addListener((id) => {
    if (!activity.held && activity.tab === id) activity.stop("Page changed");
    if (shared?.tab === id) shared = undefined;
    if (current?.tab === id) finish();
  });
  browser.permissions.onRemoved.addListener(({ origins }) => {
    if (!origins?.length) return;
    if (pendingRestore?.origin === webOrigin) pendingRestore = undefined;
    if (activity.current?.origin === webOrigin)
      activity.stop("Website permission removed");
  });
  browser.tabs.onUpdated.addListener((id, change, tab) => {
    if (
      change.status === "loading" ||
      change.url !== undefined ||
      change.discarded
    ) {
      if (id === arming) revision++;
      if (!activity.held && activity.tab === id) {
        const grant = activity.current;
        const url = change.url ?? tab.url;
        if (
          grant?.origin &&
          (!url ||
            (grant.origin === webOrigin && url.startsWith("https:")) ||
            url.startsWith(grant.origin + "/"))
        ) {
          shared = undefined;
          if (current?.tab === id && !current.busy) finish();
          return;
        }
        const granted = !!grant;
        activity.stop(
          "Page changed",
          granted
            ? "Background access ended because the page changed. Review a fresh snapshot to continue."
            : undefined,
        );
        if (granted) {
          badge("!");
          notify("navigation", id);
        }
      }
      if (shared?.tab === id) shared = undefined;
      if (current?.tab === id && !current.busy) finish();
    }
  });
  store.onChanged.addListener((change) => {
    if (change.box && change.box.oldValue !== change.box.newValue) {
      pendingRestore = undefined;
      activity.reset();
    }
  });
  return {
    ready,
    connected(identity: string) {
      if (owner && owner !== identity) activity.stop("Agent changed");
      owner = identity;
      const saved = pendingRestore;
      pendingRestore = undefined;
      if (saved && identity && saved.owner === identity)
        activity.start(
          saved.tab,
          crypto.randomUUID(),
          undefined,
          saved.origin,
          saved.paused,
        );
      else if (saved) activity.stop("Agent changed");
    },
    interrupted() {
      shared = undefined;
      finish();
      if (!owner || !activity.current?.origin)
        activity.stop("Relay disconnected");
      else activity.current.query = undefined;
    },
    async direct(tab: number, verified: () => boolean, acrossSites = false) {
      await ready;
      const pending = current;
      const eligible = () =>
        verified() &&
        !activity.held &&
        !activity.current &&
        current === pending &&
        (!pending ||
          (pending.remembered &&
            !pending.command &&
            pending.tab === tab &&
            pending.expires > Date.now()));
      if (!eligible())
        throw new Error(
          "Connect a remembered agent and finish any action first.",
        );
      const version = ++revision;
      arming = tab;
      try {
        const selected = await browser.tabs.get(tab);
        if (
          !selected.active ||
          selected.windowId !== (await browser.windows.getLastFocused()).id
        )
          throw new Error(
            "Open the boxed page and click Nodus in the toolbar.",
          );
        if (
          acrossSites &&
          !(await browser.permissions.contains({ origins: [webOrigin] }))
        )
          throw new Error("Allow HTTPS access first.");
        const origin = acrossSites
          ? webOrigin
          : selected.url
            ? new URL(selected.url).origin
            : undefined;
        const anchor = crypto.randomUUID();
        const id = pending?.id ?? anchor;
        const [frame] = await scripting().executeScript({
          target: { tabId: tab, frameIds: [0] },
          func: page,
          args: [
            id,
            snapshotLimit,
            null,
            false,
            {
              anchor,
              deadline: Date.now() + 5000,
              origin: acrossSites ? undefined : origin,
              acrossSites,
              start: pending ? "read" : "arm",
            },
            hostedOrigin,
          ],
        });
        const { box, relayEnabled } = await store.get(["box", "relayEnabled"]);
        if (!eligible() || revision !== version || box !== tab || !relayEnabled)
          throw new Error("Page or connection changed. Try again.");
        const text = frame?.result;
        if (
          text === "login" ||
          text === "captcha" ||
          text === "payment" ||
          text === "verification"
        ) {
          activity.signal(tab, text);
          return;
        }
        if (!text || (!pending && text !== "armed"))
          throw new Error(
            "Open a regular webpage and click the Nodus toolbar icon.",
          );
        shared = pending ? { id, tab } : undefined;
        if (pending) finish(text);
        activity.start(tab, anchor, undefined, origin);
      } catch (error) {
        if (missingHost(error)) throw new Error(accessHint);
        throw error;
      } finally {
        arming = undefined;
      }
    },
    async signal(signal: BoxSignal, alive: () => boolean) {
      await ready;
      const { box, relayEnabled } = await store.get(["box", "relayEnabled"]);
      if (
        !alive() ||
        !relayEnabled ||
        typeof box !== "number" ||
        (current && signal !== "status")
      )
        return "blocked";
      if (signal !== "status") activity.signal(box, signal);
      return activity.state;
    },
    control(action: string, tab: number, code?: string, query?: string) {
      if (current && action !== "pause" && action !== "stop")
        throw new Error("Finish the current request first.");
      if (action === "stop") activity.stop("Stopped");
      else activity.control(action, tab, code, query);
    },
    cancel(id?: string) {
      if (!id) {
        owner = "";
        pendingRestore = undefined;
        activity.stop("Relay disconnected");
      }
      if (!id) shared = undefined;
      if (!id || id === current?.id) finish();
    },
    async begin(
      id: string,
      send: Request["send"],
      alive: () => boolean,
      command?: Action,
      remembered = false,
    ) {
      await ready;
      const { box, relayEnabled } = await store.get(["box", "relayEnabled"]);
      const grant = activity.current;
      if (!relayEnabled) return send("");
      if (activity.held || grant?.paused)
        return send(
          command
            ? activity.state === "waiting"
              ? "handoff"
              : activity.state
            : "",
        );
      if (!alive() || current || typeof box !== "number") return send("");
      if (command && (shared?.id !== command.snapshotId || shared.tab !== box))
        return send("stale");
      activity.withdraw();
      shared = undefined;
      const req: Request = {
        id,
        tab: box,
        command,
        remembered,
        expires: Date.now() + snapshotTimeout,
        send,
      };
      current = req;
      timer = setTimeout(() => finish(), snapshotTimeout);
      const acrossSites = grant?.origin === webOrigin;
      const review = async () => {
        req.busy = false;
        activity.publish(
          command ? "Review requested: " + command.kind : "Snapshot requested",
        );
        badge("?");
        notify("review", box);
        await store.set({ readId: command ? `action:${id}` : id });
      };
      if (
        grant &&
        grant.tab === box &&
        (!command ||
          (acrossSites && command.kind !== "fill") ||
          command.kind === "scroll" ||
          command.kind === "jump" ||
          (command.kind === "search" && grant.query === command.query))
      ) {
        if (command?.kind === "search") grant.query = undefined;
        req.busy = !!command;
        try {
          if (acrossSites) {
            // Let a just-dispatched navigation settle before taking a fresh snapshot.
            // Never replay commands when the document changes.
            if (!command) {
              for (
                let attempt = 0;
                attempt < 30 && current === req;
                attempt++
              ) {
                if ((await browser.tabs.get(box)).status !== "loading") break;
                await new Promise((resolve) => setTimeout(resolve, 100));
              }
            }
            const allowed = await browser.permissions.contains({
              origins: [webOrigin],
            });
            if (current !== req || grant !== activity.current || !alive())
              return;
            if (!allowed) {
              activity.stop("Website permission removed");
              return;
            }
          }
          const [frame] = await scripting().executeScript({
            target: { tabId: box, frameIds: [0] },
            func: page,
            args: [
              command?.snapshotId ?? id,
              snapshotLimit,
              command ?? null,
              !!command,
              {
                anchor: grant.anchor,
                deadline: req.expires,
                origin: acrossSites ? undefined : grant.origin,
                acrossSites,
              },
              hostedOrigin,
            ],
          });
          if (req !== current || grant !== activity.current || !alive()) return;
          const reason = frame?.result;
          if (
            reason === "captcha" ||
            reason === "login" ||
            reason === "verification" ||
            reason === "payment"
          ) {
            req.busy = false;
            if (command) finish("handoff");
            activity.signal(box, reason);
            return;
          }
          if (command && reason === "review") return review();
          if (command && reason === "stale") {
            req.busy = false;
            activity.record("Page changed. Request a fresh snapshot");
            finish("stale");
            return;
          }
          if (!frame?.result) {
            activity.stop(
              "Read blocked",
              "Background access ended. Check the page for login, verification or payment fields before sharing again.",
            );
            return;
          }
          if (!command) shared = { id, tab: box };
          activity.record(
            command?.kind === "search"
              ? "Search dispatched"
              : command?.kind === "jump"
                ? "Jumped to target"
                : command
                  ? "Automatic " + command.kind
                  : "Snapshot shared automatically",
          );
          finish(command ? "done" : frame.result);
        } catch (error) {
          if (req !== current) return;
          if (command && missingHost(error)) finish("permission");
          activity.stop(
            "Access interrupted",
            "Open the boxed tab and click Nodus to review access again.",
          );
        }
        return;
      }
      await review();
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
        activity.publish("Request denied");
        finish(req.command ? "denied" : "");
        return;
      }
      const tab = await browser.tabs.get(req.tab);
      await ready;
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
        activity.offer(req.tab, req.id, req.remembered, req.origin);
        finish(req.preview);
        return;
      }
      const execute = action === "approve" && !!req.command && !!req.preview;
      if (action !== "preview" && !execute) throw new Error("Review first.");
      if (req.preview && !execute) return req.preview;
      req.busy = execute;
      try {
        const [frame] = await scripting().executeScript({
          target: { tabId: req.tab, frameIds: [0] },
          func: page,
          args: [
            req.command?.snapshotId ?? req.id,
            snapshotLimit,
            req.command ?? null,
            execute,
            null,
            hostedOrigin,
          ],
        });
        if (current !== req) return;
        if (req.command && frame?.result === "stale") {
          finish("stale");
          throw new Error("Target changed. Request a fresh snapshot.");
        }
        if (!frame?.result) {
          finish(req.command && frame?.result === "" ? "unsupported" : "");
          throw new Error(
            "Page or target unavailable. Request a new snapshot.",
          );
        }
        if (execute) {
          activity.record("Approved " + req.command?.kind);
          finish("done");
          return;
        }
        if (!req.command && tab.url) req.origin = new URL(tab.url).origin;
        req.preview ??= frame.result;
        return req.preview;
      } catch (error) {
        const denied = missingHost(error);
        if (current === req && (execute || !denied))
          finish(denied && req.command ? "permission" : "");
        if (denied) throw new Error(accessHint);
        throw error;
      }
    },
  };
}
