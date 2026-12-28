export const PROTOCOL_VERSION = 1 as const;

export const relayProtocol = `nodus.v${PROTOCOL_VERSION}`;
export const heartbeatMs = 20_000;

// Only a request ID and the presence of a selection cross the relay.
export const statusRequest = /^status:([a-f0-9-]{36})$/;
export const statusResponse = /^status:([a-f0-9-]{36}):(boxed|idle)$/;

export const snapshotLimit = 8000;
export const snapshotTimeout = 45000;
export const snapshotRequest = /^snapshot:([a-f0-9-]{36})$/;
export const snapshotReply = /^snapshot:([a-f0-9-]{36}):([\s\S]{0,8000})$/;

// Only a negotiated automatic action may include an observation.
export const observedResult =
  /^observed:([a-f0-9-]{36}):(snapshotId: \1\n[\s\S]{1,7951})$/;
export const reviewKeys = [
  "Enter",
  "Escape",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
] as const;
export type Action = { snapshotId: string; observe?: boolean } & (
  | { kind: "search"; query: string }
  | { kind: "find"; text: string }
  | { kind: "press"; ref: string; key: (typeof reviewKeys)[number] }
  | { kind: "jump"; ref: string }
  | { kind: "click"; ref: string }
  | { kind: "fill"; ref: string; value: string }
  | { kind: "scroll"; pixels: number }
  | { kind: "navigate"; url: string }
);
export const actionFrame = /^action:([a-f0-9-]{36}):(.{1,16000})$/;
// A new relay opts in per request. Older workers ignore the extra JSON field.
export const actionResult =
  /^result:([a-f0-9-]{36}):(done|blocked|unknown|interrupted|denied|stale|paused|handoff|completed|permission|unsupported)$/;
export function actionOutcome(text: string, version: unknown) {
  if (text === "done" || text === "unknown") return text;
  return version === 2 &&
    /^(interrupted|denied|stale|paused|handoff|completed|permission|unsupported)$/.test(
      text,
    )
    ? text
    : "blocked";
}
export function parseAction(json: string): Action | undefined {
  try {
    const a = JSON.parse(json);
    if (
      typeof a?.snapshotId !== "string" ||
      !/^([a-f0-9-]{36})$/.test(a.snapshotId)
    )
      return;
    const ref = typeof a.ref === "string" && /^e[1-9]\d{0,3}$/.test(a.ref);
    switch (a.kind) {
      case "find":
        if (
          typeof a.text === "string" &&
          a.text.trim() &&
          a.text.length <= 120 &&
          !/\p{Cc}/u.test(a.text)
        )
          return a;
        break;
      case "press":
        if (ref && reviewKeys.includes(a.key)) return a;
        break;
      case "search":
        if (
          typeof a.query === "string" &&
          a.query.trim() &&
          a.query.length <= 256 &&
          !/\p{Cc}/u.test(a.query)
        )
          return a;
        break;
      case "jump":
        if (typeof a.ref === "string" && /^[es][1-9]\d{0,3}$/.test(a.ref))
          return a;
        break;
      case "click":
        if (ref) return a;
        break;
      case "fill":
        if (ref && typeof a.value === "string" && a.value.length <= 1000)
          return a;
        break;
      case "scroll":
        if (
          Number.isInteger(a.pixels) &&
          a.pixels !== 0 &&
          Math.abs(a.pixels) <= 2000
        )
          return a;
        break;
      case "navigate": {
        if (typeof a.url !== "string" || a.url.length > 2048) return;
        const url = new URL(a.url);
        if (
          ["http:", "https:"].includes(url.protocol) &&
          !url.username &&
          !url.password
        )
          return a;
      }
    }
  } catch {
    return;
  }
}

export const helpReasons = [
  "captcha",
  "login",
  "verification",
  "payment",
  "guidance",
] as const;
export type BoxSignal = (typeof helpReasons)[number] | "complete" | "status";
export const signalFrame =
  /^box:([a-f0-9-]{36}):(captcha|login|verification|payment|guidance|complete|status)$/;
export const signalReply =
  /^box-result:([a-f0-9-]{36}):(manual|running|waiting|paused|completed|blocked)$/;
