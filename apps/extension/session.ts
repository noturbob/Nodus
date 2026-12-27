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
  origin?: string;
  paused: boolean;
  query?: string;
};
type Hold = { tab: number; reason: Exclude<BoxSignal, "status"> };
export type SessionView = {
  hold?: Hold;
  approvalId?: string;
  mode: "manual" | "available" | "running" | "paused" | "waiting" | "completed";
  until: number;
  origin?: string;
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
    | {
        tab: number;
        id: string;
        until: number;
        origin?: string;
        approvalId?: string;
      }
    | undefined;
  let grant: Grant | undefined;
  let timer: ReturnType<typeof setTimeout>;
  const events: SessionView["events"] = [];
  function publish(label: string, notice?: string) {
    clearTimeout(timer);
    events.unshift({ at: Date.now(), label });
    events.length = Math.min(events.length, 8);
    const until = offer?.until ?? 0;
    if (until) timer = setTimeout(expire, Math.max(1, until - Date.now()));
    update({
      mode: mode(),
      origin: grant?.origin,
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
    if (offer && now >= offer.until) {
      offer = undefined;
      publish("Background offer expired");
    }
  }
  function start(
    tab: number,
    anchor: string,
    query?: string,
    origin?: string,
    paused = false,
  ) {
    if (hold || grant) throw new Error("Background access unavailable.");
    offer = undefined;
    grant = {
      tab,
      anchor,
      origin,
      paused,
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
    offer(tab: number, id: string, remembered = false, origin?: string) {
      offer = {
        tab,
        id,
        origin: remembered ? origin : undefined,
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
        const origin = offer.origin;
        offer = undefined;
        if (!match) {
          publish("Setup code rejected");
          throw new Error("Code mismatch. Share a new snapshot to try again.");
        }
        start(tab, anchor, query, origin);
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
      publish(label);
    },
  };
}
