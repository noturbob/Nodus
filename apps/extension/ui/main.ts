import { browser } from "wxt/browser";
import { panelControl } from "./panel";
import "./style.css";

document.body.insertAdjacentHTML(
  "afterbegin",
  `
<header class="flex items-center gap-2">
<svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="#3448cd" stroke-width="4"><path d="M5 27V10a5 5 0 0 1 10 0v12a5 5 0 0 0 10 0V5"/></svg>
<strong class="text-xl tracking-tight">Nodus</strong>
<span class="ml-auto text-xs text-slate-600">Local MCP</span>
</header>
<main hidden>
<svg id="drawing" class="my-3 w-full" viewBox="0 0 312 110" aria-hidden="true">
<defs><pattern id="dots" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r=".8" fill="#aab7eb"/></pattern></defs>
<rect width="312" height="110" rx="14" fill="#eef1ff"/>
<rect width="312" height="110" rx="14" fill="url(#dots)"/>
<g stroke="#3448cd" stroke-width="2" stroke-linejoin="round">
<path fill="#bbc6ff" d="M74 84V39Q74 32 81 32H124L133 41H224Q231 41 231 48V84Z"/>
<path fill="white" d="M83 86V49H143L153 37H200L210 49H239V86Z"/>
<path d="M96 63H134M96 72H122" stroke="#afbaf5"/>
<g id="tab" fill="#3448cd"><rect x="151" y="23" width="62" height="52" rx="8"/><path d="M172 49H192M182 39V59" stroke="white" stroke-width="3"/></g>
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
<button id="view">View boxed tab</button>
<button id="release" class="secondary">Release tab</button>
</section>
</main>
<p role="alert" class="mt-2 text-sm text-red-800"></p>
<footer class="mt-3 border-t border-slate-200 pt-4 text-xs text-slate-600"><p class="mb-2">Connect to share tab selection status with local MCP clients.</p><div class="flex items-center justify-between"><span role="status" id="relay">Local relay offline</span><button id="toggle" class="w-auto! px-3! py-2!" disabled>Connect</button></div>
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
  form.hidden = selected;
  get("section").hidden = !selected;
  get("h1").textContent = selected ? "One tab selected" : "Boxed Mode";
  get("#hint").textContent = selected
    ? "Switch tabs freely. Releasing the tab leaves it open."
    : "New boxes open google.com in the background.";
  document.body.classList.toggle("selected", selected);
}
function run(job: () => Promise<void>) {
  alertText.textContent = "";
  job().catch((error) => {
    alertText.textContent = error.message;
  });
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
async function refreshRelay() {
  const { relayEnabled, relay } = await browser.storage.session.get([
    "relayEnabled",
    "relay",
  ]);
  get("#relay").textContent = relayEnabled
    ? (labels[String(relay)] ?? labels.connecting)
    : labels.offline;
  toggle.textContent = relayEnabled ? "Disconnect" : "Connect";
  toggle.onclick = () =>
    run(() => browser.storage.session.set({ relayEnabled: !relayEnabled }));
  toggle.disabled = false;
}
browser.storage.session.onChanged.addListener((changes) => {
  if (changes.relayEnabled || changes.relay) run(refreshRelay);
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
  get("#drawing").classList.toggle("hidden", active);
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
