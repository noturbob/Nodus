import type { BoxSignal } from "@nodus/protocol";

const prompts = {
  captcha: "Complete the CAPTCHA in the boxed tab. Return here to resume.",
  login: "Sign in directly on the website. Keep passwords out of chat.",
  verification:
    "Complete verification in the boxed tab. Never send the code to the agent.",
  payment: "Review payment details yourself in the boxed tab.",
  guidance:
    "Your agent needs guidance. Check the boxed tab and your agent conversation.",
  complete: "The agent reported completion. Access has ended.",
};
const minute = 60_000;
export type Grant = {
  tab: number;
  anchor: string;
  until: number;
  idle: number;
  paused: boolean;
  query?: string;
};
type Hold = { tab: number; reason: Exclude<BoxSignal, "status"> };
export type SessionView = {
  hold?: Hold;
  approvalId?: string;
  mode: "manual" | "available" | "running" | "paused" | "waiting" | "completed";
  until: number;
  notice?: string;
  events: { at: number; label: string }[];
};

export function session(
  update: (view: SessionView) => void,
  invalidate: () => void,
) {
  let hold: Hold | undefined;
  function mode(): SessionView["mode"] {
    if (hold) return hold.reason === "complete" ? "completed" : "waiting";
    return grant
      ? grant.paused
        ? "paused"
        : "running"
      : offer
        ? "available"
        : "manual";
  }
  let offer:
    | { tab: number; id: string; until: number; approvalId?: string }
    | undefined;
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
      mode: mode(),
      approvalId: offer?.approvalId,
      hold,
      until,
      notice: hold ? prompts[hold.reason] : notice,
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
      publish("Background offer expired");
    }
  }
  function start(tab: number, anchor: string, query?: string) {
    if (hold || grant) throw new Error("Background access unavailable.");
    offer = undefined;
    grant = {
      tab,
      anchor,
      until: Date.now() + 30 * minute,
      idle: Date.now() + 10 * minute,
      paused: false,
      query: typeof query === "string" ? query.trim().slice(0, 256) : undefined,
    };
    publish("Background reading enabled");
  }
  return {
    start,
    stop,
    get state() {
      expire();
      const state = mode();
      return state === "available" ? "manual" : state;
    },
    get held() {
      return !!hold;
    },
    signal(tab: number, reason: Exclude<BoxSignal, "status">) {
      if (hold || grant?.paused) return;
      hold = { tab, reason };
      stop(reason === "complete" ? "Task finished" : "Help needed");
    },
    expire,
    publish,
    get current() {
      expire();
      return grant;
    },
    get tab() {
      return grant?.tab ?? offer?.tab ?? hold?.tab;
    },
    reset() {
      hold = undefined;
      events.length = 0;
      stop("Selection changed");
    },
    offer(tab: number, id: string, remembered = false) {
      offer = {
        tab,
        id,
        approvalId: remembered ? crypto.randomUUID() : undefined,
        until: Date.now() + 2 * minute,
      };
      publish("Snapshot shared");
    },
    withdraw() {
      if (offer) {
        offer = undefined;
        publish("New request");
      }
    },
    control(action: string, tab: number, code?: string, query?: string) {
      expire();
      if (hold) {
        if (
          hold.tab !== tab ||
          action !== "resume" ||
          hold.reason === "complete"
        )
          throw new Error("Release the box before starting another task.");
        hold = undefined;
        publish(
          "Returned to manual review",
          "Ask your agent to request a fresh snapshot.",
        );
        return;
      }
      if (action === "enable" && offer?.tab === tab) {
        const match = offer.approvalId
          ? offer.approvalId === code
          : offer.id.slice(0, 8) === code?.trim().toLowerCase();
        const anchor = offer.id;
        offer = undefined;
        if (!match) {
          publish("Setup code rejected");
          throw new Error("Code mismatch. Share a new snapshot to try again.");
        }
        start(tab, anchor, query);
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
