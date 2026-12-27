const minute = 60_000;
export type Grant = {
  tab: number;
  anchor: string;
  until: number;
  idle: number;
  paused: boolean;
};
export type SessionView = {
  mode: "manual" | "available" | "running" | "paused";
  until: number;
  notice?: string;
  events: { at: number; label: string }[];
};

export function session(
  update: (view: SessionView) => void,
  invalidate: () => void,
) {
  let offer: { tab: number; id: string; until: number } | undefined;
  let grant: Grant | undefined;
  let timer: ReturnType<typeof setTimeout>;
  const events: SessionView["events"] = [];
  function publish(label: string, notice?: string) {
    clearTimeout(timer);
    events.unshift({ at: Date.now(), label });
    events.length = Math.min(events.length, 8);
    const until = grant
      ? Math.min(grant.until, grant.idle)
      : (offer?.until ?? 0);
    if (until) timer = setTimeout(expire, Math.max(1, until - Date.now()));
    update({
      mode: grant
        ? grant.paused
          ? "paused"
          : "running"
        : offer
          ? "available"
          : "manual",
      until,
      notice,
      events: [...events],
    });
  }
  function stop(label: string, notice?: string) {
    grant = undefined;
    offer = undefined;
    invalidate();
    publish(label, notice);
  }
  function expire() {
    const now = Date.now();
    if (grant && now >= Math.min(grant.until, grant.idle))
      stop(
        "Background access expired",
        "Background access expired. Share another snapshot to enable it again.",
      );
    else if (offer && now >= offer.until) {
      offer = undefined;
      publish("Setup code expired");
    }
  }
  return {
    stop,
    expire,
    publish,
    get current() {
      expire();
      return grant;
    },
    get tab() {
      return grant?.tab ?? offer?.tab;
    },
    reset() {
      events.length = 0;
      stop("Selection changed");
    },
    offer(tab: number, id: string) {
      offer = { tab, id, until: Date.now() + 2 * minute };
      publish("Snapshot shared");
    },
    withdraw() {
      if (offer) {
        offer = undefined;
        publish("New request");
      }
    },
    control(action: string, tab: number, code?: string) {
      expire();
      if (action === "enable" && offer?.tab === tab) {
        const match = offer.id.slice(0, 8) === code?.trim().toLowerCase();
        const anchor = offer.id;
        offer = undefined;
        if (!match) {
          publish("Setup code rejected");
          throw new Error("Code mismatch. Share a new snapshot to try again.");
        }
        grant = {
          tab,
          anchor,
          until: Date.now() + 30 * minute,
          idle: Date.now() + 10 * minute,
          paused: false,
        };
        publish("Background reading enabled");
        return;
      }
      if (!grant || grant.tab !== tab)
        throw new Error("Session unavailable. Share a fresh snapshot.");
      if (action === "pause") {
        grant.paused = true;
        invalidate();
        publish("Paused");
      } else if (action === "resume" && grant.paused) {
        grant.paused = false;
        publish("Resumed");
      } else throw new Error("Invalid session transition.");
    },
    record(label: string) {
      if (grant) grant.idle = Date.now() + 10 * minute;
      publish(label);
    },
  };
}
