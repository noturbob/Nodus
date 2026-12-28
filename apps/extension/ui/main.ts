import { browser } from "wxt/browser";
import type { SessionView } from "../session";
import { webOrigin } from "../sites";
import { hostedOrigin, keyFormat } from "../trust";
import { panelControl } from "./panel";
import "./style.css";

document.body.insertAdjacentHTML(
  "afterbegin",
  `
<header class="flex items-center gap-2">
<svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="#136552" stroke-width="4"><path d="M5 27V10a5 5 0 0 1 10 0v12a5 5 0 0 0 10 0V5"/></svg>
<strong class="text-xl tracking-tight">Nodus</strong>
<span id="health" class="ml-auto">Offline</span>
</header>
<main hidden>
<svg id="drawing" class="w-full" viewBox="0 0 320 120" aria-hidden="true">
<defs><pattern id="dots" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r=".9" fill="#90b7a5"/></pattern></defs>
<rect width="320" height="120" rx="16" fill="#d6ece1"/><rect width="320" height="120" rx="16" fill="url(#dots)"/>
<g stroke="#123d33" stroke-width="2" stroke-linejoin="round">
<rect x="102" y="28" width="138" height="76" rx="8" fill="#9bc9b7"/>
<rect x="86" y="17" width="138" height="76" rx="8" fill="#fffef7"/>
<path d="M86 38h138M96 28h4m4 0h4m4 0h4" stroke-linecap="round"/>
<rect x="129" y="23" width="48" height="15" rx="3" fill="#ffc062"/>
<path d="M101 54h50m-50 10h73m-73 10h36" stroke="#7a998e" stroke-width="4" stroke-linecap="round"/>
<path d="M179 55l39 14-16 5 8 14-8 5-8-15-10 12Z" fill="#ffc062"/>
<path d="M61 44v14m-7-7h14m190 13v20m-10-10h20" stroke-linecap="round"/>
</g></svg>
<h1 class="text-2xl font-semibold tracking-tight"></h1>
<p id="hint" class="mt-1 mb-5 text-sm text-slate-600"></p>
<form hidden>
<button>Open new boxed tab</button>
<button type="button" class="secondary" id="current">Box this tab</button>
</form>
<section hidden>
<aside hidden class="mb-3 rounded-xl bg-indigo-50 p-3 text-sm">
<strong>Snapshot requested</strong>
<p class="my-2">Review the text before sending it to the local relay and requesting agent. It may contain private information.</p>
<pre hidden class="mb-2 max-h-36 overflow-auto whitespace-pre-wrap break-all bg-white p-2 text-xs"></pre>
<button id="preview">Preview text locally</button>
<button id="share" hidden>Share once</button>
<button id="deny" class="secondary">Deny</button>
</aside>
<div id="session" class="mb-3 text-sm">
<div class="flex items-center justify-between"><strong id="mode">Manual review</strong><button id="stop" class="w-auto! bg-red-50! text-red-800! py-2! px-3!">Stop &amp; disconnect</button></div>
<p role="status" id="sessionNotice" hidden class="my-2 rounded-lg bg-amber-50 p-2 text-amber-950"></p>
<p id="expires" class="text-xs text-slate-600"></p>
<div id="direct" hidden class="my-2">
<div id="webMode" hidden>
<p class="text-xs">Allow this agent to read signed-in pages, scroll, search and follow links in this tab until closed or released. Across sites, the agent can also start a YouTube Short. Other buttons and edits need review. Browser permission covers all HTTPS sites across tabs until removed.</p>
<button id="autonomous" class="mt-2">Browse across sites</button></div>
<button id="startReading" class="secondary mt-2">Read this site only until tab closes</button>
</div>
<div id="setup" hidden class="mt-2">
<div id="codeEntry"><label for="code">First 8 characters of the snapshot ID returned to your agent</label>
<input id="code" maxlength="8" autocomplete="off" spellcheck="false" class="my-2 w-full rounded-lg border border-slate-400 p-2 font-mono"></div>
<p class="text-xs text-slate-700">Allow automatic reads of new text on this page and scrolling by distance or to a listed target if enabled. Access lasts until the tab closes or is released. Remembered agents can continue on this site. Temporary connections require fresh approval after navigation.</p>
<label class="block my-2">Optional one-time Google search<input id="query" class="w-full rounded-lg border p-2" autocomplete="off" maxlength="256" placeholder="Exact public search terms"></label>
<button id="enable" class="secondary">Allow background reading</button>
</div>
<button id="pause" class="secondary" hidden>Pause</button>
<button id="resume" class="secondary" hidden>Resume</button>
<details class="mt-2"><summary class="cursor-pointer">Recent activity</summary><ol id="events" class="max-h-32 overflow-auto text-xs"></ol></details>
</div>
<button id="view">View boxed tab</button>
<button id="release" class="secondary">Release tab</button>
</section>
<details hidden id="webAccess" class="mt-3 text-xs">
<summary>Website permissions</summary>
<button id="removeAccess" class="secondary">Remove HTTPS access</button>
</details>
</main>
<p role="alert" class="mt-2 text-sm text-red-800"></p>
<footer class="mt-3 border-t border-slate-200 pt-4 text-xs text-slate-600"><p id="relayHelp" class="mb-2">Start pnpm pair codex or pnpm pair claude in the Nodus workspace, then connect.</p><div class="flex items-center justify-between"><span role="status" id="relay">Local relay offline</span><button id="toggle" class="w-auto! px-3! py-2!" disabled>Connect</button></div>
<button id="retry" class="secondary" hidden>Retry now</button>
<div id="pairing" hidden class="mt-3 text-sm text-slate-800">
<p id="pairInfo" role="status"></p>
<output id="pairDigits" class="block text-center font-mono text-2xl font-bold tracking-widest text-indigo-800"></output>
<p id="pairExpiry" class="text-center text-xs"></p>
<button id="pairStart" class="secondary">Pair an agent</button>
<button id="pairApprove" hidden class="mt-2">Numbers match · Approve</button>
<button id="pairCancel" hidden class="secondary">Cancel</button>
</div>
<details id="remember" class="mt-3"><summary class="cursor-pointer font-semibold">Remember agent</summary>
<p class="my-2">Run pnpm setup:agent codex or pnpm setup:agent claude once. Paste the private key here, never in chat.</p>
<input type="password" id="agentKey" autocomplete="off" aria-label="Private setup key" placeholder="Private setup key" class="w-full rounded-lg border p-2">
<button class="secondary" id="saveAgent">Save and connect</button></details>
<button hidden class="secondary" id="forget">Forget agent</button>
<button hidden class="secondary" id="panel">Open side panel</button></footer>`,
);

function get<T extends HTMLElement = HTMLElement>(selector: string) {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(selector);
  return el;
}
if (
  location.pathname.endsWith("sidepanel.html") &&
  !import.meta.env.FIREFOX &&
  !browser.sidePanel?.open
) {
  get("#current").hidden = true;
}
const alertText = get('[role="alert"]');
const form = get<HTMLFormElement>("form");
let box: number | undefined;
function render(id?: number) {
  box = id;
  const selected = id !== undefined;
  get("main").hidden = false;
  get("#drawing").classList.toggle("hidden", selected);
  form.hidden = selected;
  get("section").hidden = !selected;
  get("h1").textContent = selected ? "One tab selected" : "Boxed Mode";
  get("#hint").textContent = selected
    ? "Keep this tab open. Switch tabs freely after granting access."
    : "New boxes open google.com in the background.";
  document.body.classList.toggle("selected", selected);
}
function run(job: () => Promise<void>) {
  alertText.textContent = "";
  job().catch((error) => {
    alertText.textContent = error.message;
  });
}
const permission = { origins: [webOrigin] };
if (
  browser.runtime.getManifest().optional_host_permissions?.includes(webOrigin)
) {
  get("#webMode").hidden = false;
  async function refresh() {
    get("#webAccess").hidden = !(
      await browser.permissions.getAll()
    ).origins?.some((origin) => origin.startsWith("https:"));
  }
  get("#removeAccess").onclick = () =>
    run(async () => {
      const origins =
        (await browser.permissions.getAll()).origins?.filter((origin) =>
          origin.startsWith("https:"),
        ) ?? [];
      if (origins.length) await browser.permissions.remove({ origins });
      await refresh();
    });
  browser.permissions.onAdded.addListener(refresh);
  browser.permissions.onRemoved.addListener(refresh);
  run(refresh);
}
async function send(action: string) {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const result = await browser.runtime.sendMessage({
    action,
    id: action === "release" ? box : tab?.id,
    windowId: tab?.windowId,
  });
  if (result.error) throw new Error(result.error);
}
form.onsubmit = (e) => {
  e.preventDefault();
  run(() => send("new"));
};
get("#current").onclick = () => run(() => send("current"));
get("#release").onclick = () => run(() => send("release"));
get("#view").onclick = () =>
  run(async () => {
    if (box === undefined) return;
    const tab = await browser.tabs.update(box, { active: true });
    if (tab) await browser.windows.update(tab.windowId, { focused: true });
  });
if (document.body.classList.contains("popup")) {
  const panel = get("#panel");
  run(async () => {
    const { id } = await browser.windows.getCurrent();
    if (id === undefined) return;
    const control = panelControl(id);
    panel.textContent = control.label;
    panel.hidden = false;
    panel.onclick = () =>
      run(async () => {
        await control.open();
        window.close();
      });
  });
}
browser.storage.session.onChanged.addListener((changes) => {
  if (changes.box) render(changes.box.newValue as number | undefined);
});
run(async () =>
  render((await browser.storage.session.get("box")).box as number | undefined),
);

const toggle = get<HTMLButtonElement>("#toggle");
const labels: Record<string, string> = {
  offline: "Local relay offline",
  connecting: "Connecting to relay…",
  retrying: "Relay offline · Retrying…",
  online: "Local relay connected",
};
let connection = "";
function updateDirect() {
  get("#direct").hidden =
    !connection || get("#session").dataset.mode !== "manual";
}
function startReading(acrossSites: boolean) {
  const id = box,
    token = connection;
  run(async () => {
    if (acrossSites && !(await browser.permissions.request(permission)))
      throw new Error(
        "Website access declined. You can still use this site only.",
      );
    const result = await browser.runtime.sendMessage({
      action: "direct",
      id,
      connection: token,
      acrossSites,
    });
    if (result.error) throw new Error(result.error);
  });
}
get("#startReading").onclick = () => startReading(false);
get("#autonomous").onclick = () => startReading(true);
async function refreshRelay() {
  const {
    relayEnabled,
    relay,
    connection: active,
  } = await browser.storage.session.get([
    "relayEnabled",
    "relay",
    "connection",
  ]);
  const { agentKey } = await browser.storage.local.get("agentKey");
  connection =
    relayEnabled && relay === "online" && typeof active === "string"
      ? active
      : "";
  updateDirect();
  const health = get("#health");
  health.dataset.live = String(!!relayEnabled && relay === "online");
  health.textContent = !relayEnabled
    ? "Offline"
    : relay === "online"
      ? "Online"
      : relay === "unverified"
        ? "Check key"
        : "Connecting";
  if (hostedOrigin)
    get("#remember p").textContent =
      "Use a local setup key or create a device key at " +
      hostedOrigin +
      ". Shared data for hosted agents passes through this service.";
  const agent = keyFormat.exec(String(agentKey));
  get("#remember").hidden = !!agent;
  get("#forget").hidden = !agent;
  get("#relay").textContent = relayEnabled
    ? (labels[String(relay)] ?? labels.connecting)
    : labels.offline;
  if (agent) {
    get("#relay").textContent =
      (agent[1] ?? agent[3]) +
      " · " +
      ((agent[2] ?? agent[4]) === "actions" ? "Reviewed actions" : "Read only");
    get("#relayHelp").textContent = !relayEnabled
      ? "Disconnected"
      : relay === "online"
        ? "Connected"
        : "Waiting for agent. Check the setup key and port 8787.";
  } else
    get("#relayHelp").textContent =
      "For a temporary session, run pnpm pair codex or pnpm pair claude, then connect.";
  if (agent?.[3] && relayEnabled && relay !== "online")
    get("#relayHelp").textContent = "Waiting for hosted relay";
  if (agent?.[3])
    get("#relayHelp").textContent += " · Shared data via " + hostedOrigin;
  get("#relayHelp").hidden = !agent && !!relayEnabled;
  get("#retry").hidden =
    !relayEnabled || !["unverified", "retrying"].includes(String(relay));
  if (relay === "unverified" && agent)
    get("#relayHelp").textContent =
      "Agent verification failed. Check the saved key or the running relay.";
  get("#pairing").hidden = !!agent || relay !== "online" || !relayEnabled;
  toggle.textContent = relayEnabled ? "Disconnect" : "Connect";
  toggle.onclick = () =>
    run(async () => {
      await browser.storage.local.set({
        autoConnect: !!agent && !relayEnabled,
      });
      await browser.storage.session.set({ relayEnabled: !relayEnabled });
    });
  toggle.disabled = false;
}
browser.storage.session.onChanged.addListener((changes) => {
  if (changes.connection || changes.relayEnabled || changes.relay)
    run(refreshRelay);
});
browser.storage.local.onChanged.addListener((changes) => {
  if (changes.agentKey) run(refreshRelay);
});
get("#saveAgent").onclick = () =>
  run(async () => {
    const input = get<HTMLInputElement>("#agentKey");
    const agentKey = input.value.trim();
    if (!keyFormat.test(agentKey))
      throw new Error("Paste the full key from setup:agent.");
    if (agentKey.startsWith("nodus1-hosted-")) {
      if (!hostedOrigin)
        throw new Error("This build supports local agents only.");
      if (
        !confirm(
          `Connect to ${hostedOrigin}? Shared page text, actions and results pass through this service. Only continue if you trust it.`,
        )
      )
        return;
    }
    input.value = "";
    await browser.storage.session.set({ relayEnabled: false });
    await browser.storage.local.set({ agentKey, autoConnect: true });
    await browser.storage.session.set({ relayEnabled: true });
  });
get("#forget").onclick = () =>
  run(async () => {
    await browser.storage.session.set({ relayEnabled: false });
    await browser.storage.local.remove(["agentKey", "autoConnect"]);
  });
run(refreshRelay);

const preview = get("pre");
function renderRequest(id: unknown) {
  const active = typeof id === "string";
  const command = active && id.startsWith("action:");
  get("aside strong").textContent = command
    ? "Action requested"
    : "Snapshot requested";
  get("aside p").textContent = command
    ? "Check the target and any text carefully. Websites can react immediately. Deny sensitive or unexpected actions."
    : "Review the text before sharing. It may contain private information.";
  get("#preview").textContent = command
    ? "Review action"
    : "Preview text locally";
  get("#share").textContent = command ? "Approve once" : "Share once";
  get("aside").hidden = !active;
  get("#drawing").classList.toggle("hidden", active || box !== undefined);
  preview.textContent = "";
  preview.hidden = true;
  get("#share").hidden = true;
  get("#preview").hidden = false;
  alertText.textContent = "";
  if (!active) return;
  for (const action of ["preview", "share", "deny"]) {
    get(`#${action}`).onclick = () =>
      run(async () => {
        const result = await browser.runtime.sendMessage({
          action: command && action === "share" ? "approve" : action,
          readId: id,
        });
        if (result.error) throw new Error(result.error);
        if (
          result.text &&
          (await browser.storage.session.get("readId")).readId === id
        ) {
          preview.textContent = result.text;
          preview.hidden = false;
          get("#preview").hidden = true;
          get("#share").hidden = false;
        }
      });
  }
}
browser.storage.session.onChanged.addListener((changes) => {
  if (changes.readId) renderRequest(changes.readId.newValue);
});
run(async () =>
  renderRequest((await browser.storage.session.get("readId")).readId),
);

const code = get<HTMLInputElement>("#code");
const modes = {
  manual: "Manual review",
  available: "Optional access",
  running: "Reading enabled",
  paused: "Paused",
  waiting: "Needs your help",
  completed: "Task complete",
};
let approvalId: string | undefined;
function renderSession(view?: SessionView) {
  if (!view) return;
  get("#session").dataset.mode = view.mode;
  updateDirect();
  get("#mode").textContent =
    view.mode === "running" && view.origin === webOrigin
      ? "Browsing across sites"
      : modes[view.mode];
  const notice = get("#sessionNotice");
  notice.hidden = !view.notice;
  notice.textContent = view.notice ?? "";

  if (view.mode !== "available") get<HTMLInputElement>("#query").value = "";
  approvalId = view.approvalId;
  get("#codeEntry").hidden = !!approvalId;
  if (approvalId || view.mode !== "available") code.value = "";
  get("#setup").hidden = view.mode !== "available";
  get("#pause").hidden = view.mode !== "running";
  get("#resume").hidden = view.mode !== "paused" && view.mode !== "waiting";
  get("#view").textContent =
    view.mode === "waiting"
      ? "Take over"
      : view.mode === "completed"
        ? "View results"
        : "View boxed tab";
  get("#resume").textContent =
    view.mode === "waiting" ? "Resume agent in manual mode" : "Resume";
  get("#expires").textContent = view.until
    ? `Offer expires at ${new Date(view.until).toLocaleTimeString()}`
    : view.mode === "running" || view.mode === "paused"
      ? "Until tab closes · " +
        (view.origin === webOrigin
          ? "Across HTTPS sites"
          : (view.origin ?? "Current document"))
      : "";
  get("#events").replaceChildren(
    ...view.events.map((event) => {
      const line = document.createElement("li");
      line.className = "my-2";
      line.textContent = `${new Date(event.at).toLocaleTimeString()} · ${event.label}`;
      return line;
    }),
  );
}
for (const action of ["enable", "pause", "resume", "stop"]) {
  get(`#${action}`).onclick = () =>
    run(async () => {
      const result = await browser.runtime.sendMessage({
        action,
        id: box,
        query:
          action === "enable"
            ? get<HTMLInputElement>("#query").value
            : undefined,
        code: action === "enable" ? (approvalId ?? code.value) : undefined,
      });
      if (result.error) throw new Error(result.error);
    });
}
browser.storage.session.onChanged.addListener((changes) => {
  if (changes.session) renderSession(changes.session.newValue as SessionView);
});
run(async () =>
  renderSession(
    (await browser.storage.session.get("session")).session as SessionView,
  ),
);

type PairView = {
  state: "idle" | "code" | "confirm" | "paired" | "error";
  id?: string;
  client?: string;
  confirmation?: string;
  code?: string;
  actions?: boolean;
  expires?: number;
  message?: string;
};
function renderPair(info?: PairView) {
  const state = info?.state ?? "idle";
  const confirm = state === "confirm";
  const paired = state === "paired";
  const scope = info?.actions
    ? "Snapshots and reviewed actions"
    : "Snapshots and handoffs";
  get("#pairStart").hidden = confirm || paired || state === "code";
  get("#pairApprove").hidden = !confirm;
  get("#pairCancel").hidden = state === "idle" || state === "error";
  get("#pairCancel").textContent = paired
    ? "Revoke access"
    : confirm
      ? "Deny"
      : "Cancel";
  get("#pairDigits").textContent = confirm
    ? (info?.confirmation ?? "")
    : (info?.code ?? "");
  get("#pairExpiry").textContent = info?.expires
    ? `Expires at ${new Date(info.expires).toLocaleTimeString()}`
    : "";
  get("#pairInfo").textContent =
    state === "code"
      ? "Enter this code in the terminal that started pairing. Keep it out of chat."
      : confirm
        ? `Request from ${info?.client}. ${scope}. Approve only if your terminal shows this number.`
        : paired
          ? `Agent paired · ${scope}`
          : (info?.message ?? "");
  get("#pairApprove").onclick = () => pair("approve", info?.id);
}
function pair(operation: string, requestId?: string) {
  run(async () => {
    const result = await browser.runtime.sendMessage({
      action: "pair",
      operation,
      requestId,
    });
    if (result.error) throw new Error(result.error);
  });
}
get("#retry").onclick = () => pair("retry");
get("#pairStart").onclick = () => pair("start");
get("#pairCancel").onclick = () => pair("revoke");
browser.storage.session.onChanged.addListener((changes) => {
  if (changes.pairing) renderPair(changes.pairing.newValue as PairView);
});
run(async () =>
  renderPair(
    (await browser.storage.session.get("pairing")).pairing as PairView,
  ),
);
