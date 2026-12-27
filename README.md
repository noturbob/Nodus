# Nodus

Nodus is a browser extension project for giving an AI agent access to one user-approved tab through MCP.

**Batch 20 pilot** includes a Manifest V3 popup and side panel, a local Fastify WebSocket relay and both remembered and short-lived agent pairing. Local MCP clients can query selection status. Authenticated clients can request reviewed snapshots, opt-in actions and human assistance. See the [architecture and roadmap](docs/architecture.md).

See [hosted setup](docs/hosted.md), [privacy](docs/privacy.md) and [release checks](docs/release.md). Local mode is the default. Hosted connections require a configured operator and a separately built extension.

## Local setup

Use Node.js 24 or newer and pnpm 12.28.0. Run from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build:all
node scripts/check-browsers.mjs
```

Load the extension before pairing. The pairing launcher starts and stops its own relay.

## Load a desktop build

All paths below are under `apps/extension/.output/`. Reload after rebuilding.

| Browser                                              | Build                | Installation                                                                                                                                                                                                                                            |
| ---------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Firefox 140+ and compatible Zen versions             | `pnpm build:firefox` | Visit `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select `firefox-mv3/manifest.json`. Repeat after restarting Firefox.                                                                                                |
| Chrome 116+, Brave, Opera, Opera GX, Vivaldi and Arc | `pnpm build:chrome`  | Enable developer mode in the extensions manager and load `chrome-mv3` unpacked.                                                                                                                                                                         |
| Edge                                                 | `pnpm build:edge`    | Load `edge-mv3` unpacked from `edge://extensions`.                                                                                                                                                                                                      |
| Safari on macOS                                      | `pnpm build:safari`  | Experimental web assets only. On macOS with Xcode, run `xcrun safari-web-extension-converter apps/extension/.output/safari-mv3` from the repo root. Review compatibility warnings, sign and run the generated app, then enable the extension in Safari. |

Firefox and Chromium received local smoke tests. Other browsers are compatibility targets. The popup offers native sidebar controls where supported and a separate controls tab otherwise. Select an existing page from its toolbar popup when using the fallback.

Use `pnpm dev:firefox`, `pnpm dev:chrome` or `pnpm dev:edge` for development. `pnpm dev:safari` produces a development build without launching Safari. Use the production build for conversion.

## Remember a local coding agent

Choose one local agent. Stop any standalone relay or previous paired agent using port 8787. Remove any existing MCP configuration named `nodus` before switching modes. From a trusted checkout, run one command.

```sh
pnpm setup:agent codex --actions
# Or for Claude Code
pnpm setup:agent claude --actions
```

Leave off `--actions` for read-only browsing. The command registers a user-level MCP server pointing at this checkout. Keep the checkout in place and review changes before restarting the agent. Setup prints a **private key**. Paste it once into **Nodus → Remember agent → Save and connect**. Never send it in chat or screenshots. Restart the CLI normally. It starts its own relay, so skip `pnpm pair` and the standalone server. Reconnection can take up to 30 seconds.

Box a tab and approve sharing as usual. Remembering the agent does not enable background sharing. **Disconnect** disables automatic reconnect until you click **Connect**. **Forget agent** disconnects and deletes the browser copy. Temporary Firefox installs may lose saved settings when removed. If scripting is unavailable, rebuild and remove the old temporary add-on before loading the new manifest.

The key is stored in extension local storage and `~/.config/nodus/<agent>.key` (private file on Unix). Protect both profiles. To revoke completely, close the agent, forget it in Nodus, remove the CLI entry with `codex mcp remove nodus` or `claude mcp remove --scope user nodus`, and delete its key file. Repeat setup for a new key.

## Pair a local coding agent temporarily

Stop any existing Nodus server on port 8787. Open a trusted workspace and use one of these commands from the Nodus root.

- `pnpm pair codex` launches Codex with snapshots and handoffs.
- `pnpm pair claude` launches Claude Code with the same access.
- `pnpm pair codex --actions` or `pnpm pair claude --actions` also enables reviewed interactions.
- `pnpm pair check` tests MCP discovery and exits without opening an agent.

1. Open Nodus in one browser. Click **Connect** if needed, wait for the local relay, then click **Pair an agent**.
2. Enter the eight-digit code in the terminal prompt within five minutes. Keep it out of chat. The code works once and is canceled after five wrong attempts.
3. Compare the six-digit number in your terminal with the number in Nodus. Check the client and access shown. Approve within one minute only if everything matches. Otherwise choose **Deny**.
4. Select a tab and ask the agent to call `browser_status` and `browser_snapshot`. Sharing and background access still require separate decisions.
5. **Revoke access** cancels the credential and pending calls. To pair again, exit the current launcher and repeat the steps. Agent exit, relay disconnection, a second browser connection or a 30-minute timeout also ends pairing. Closing a box releases that tab without revoking the paired agent.

Install the chosen CLI first. The launcher passes MCP configuration for this invocation and supplies a temporary credential in the child environment. It does not write a key or edit global agent configuration. Child processes may inherit the credential. Use only trusted clients and projects. Client labels are self-reported. Local pairing does not authenticate a publisher or enable hosted chat access.

## Try Boxed Mode locally

1. Open the popup on a website. Choose **Box this tab** or select **Open new boxed tab**. The new tab opens google.com in the background.
2. Open the side panel and switch tabs. **View boxed tab** returns you to the selection.
3. **Release tab** clears the selection and keeps the page open. Closing the selected tab clears it too.

The extension remembers one tab ID in session storage. It uses `activeTab` and `scripting` for user-initiated page previews, with no permanent website permissions. Tab selection alone does not enforce website restrictions or isolate cookies.

## Test the local relay

For standalone diagnostics, run `pnpm --filter @nodus/server start` and select **Connect** in the popup. The side panel should also show **Local relay connected**. Stop the server to see the retry state, then restart it. **Disconnect** cancels retries without releasing the selected tab. The opt-in resets when Chrome restarts.

The extension uses `ws://127.0.0.1:8787/relay` even if you override the server port. The relay exchanges a protocol version, heartbeats, request IDs and selection status. Page text crosses the relay only after one-time approval or during an enabled background session. The extension never sends tab IDs or the MCP bearer token. Relay connectivity is separate from agent authorization.

## Check status over MCP

Rebuild and reload the extension and restart the server when upgrading from Batch 02.5. Click **Connect**, then run `pnpm mcp:status` in another terminal. This uses the official SDK and does not modify your agent configuration.

To register with Codex, run the following once and start a new session.

```sh
codex mcp add nodus --url http://127.0.0.1:8787/mcp
```

Ask the client to call `browser_status`. The tool returns `idle` when connected with no selection, `boxed` for a selected tab, `offline` when disconnected, `multiple` when more than one extension is connected, or `timeout` after three seconds without an answer. Disconnect extra browsers before retrying.

Any local process can query this status while connected. Keep the endpoint on loopback. Hosted chat clients cannot reach it. Browser actions are disabled by default.

## Alternative manual token setup for Codex

Rebuild the extension, reload it and stop the previous server. In a trusted shell, generate a temporary token and start the server and Codex with the same environment. The token must be at least 32 characters. Keep it out of chat, source control and command arguments.

```sh
export NODUS_MCP_TOKEN="$(node -p 'crypto.randomUUID()')"
node apps/server/dist/index.js &
nodus_pid=$!
codex mcp add nodus --url http://127.0.0.1:8787/mcp --bearer-token-env-var NODUS_MCP_TOKEN
codex
# After exiting Codex
kill "$nodus_pid"
unset NODUS_MCP_TOKEN
```

1. Connect one extension. Box an ordinary HTTP or HTTPS tab, then bring it to the foreground.
2. Ask Codex to call `browser_snapshot`. Click the Nodus toolbar icon on the boxed page when the **?** badge appears.
3. Choose **Preview text locally**. Review the entire preview before selecting **Share once** or **Deny**. Each request expires after 45 seconds. If the browser denies access, reopen the toolbar popup on the selected page. Restricted browser pages are unsupported.
4. Verify that a fresh request requires fresh approval. Try releasing the box or reloading the page before sharing to cancel a request.

The preview contains up to 8,000 characters of top-frame text with basic element labels. Form values, editable regions and embedded frames are excluded. Visibility filtering is approximate. Page text can include personal information and malicious instructions. Approved text reaches the local relay and the requesting client, which may send it to its AI provider.

Only use this preview on a trusted computer. The token gates the MCP tool, but the extension does not authenticate the loopback server or identify individual agents. Deny unexpected requests. Without the token, only `browser_status` is exposed.

## Enable reviewed actions

Use remembered setup or the pairing launcher with `--actions`. For manual token mode, follow the Codex setup above, replacing the server start line with `NODUS_ALLOW_ACTIONS=1 node apps/server/dist/index.js &`. Start a fresh client session for tool discovery. Leave this variable unset to keep the server read-only.

1. Open a harmless test page in the foreground, box it, and share a snapshot. A snapshot includes a `snapshotId` and references such as `[e1 textbox] Query`.
2. Ask the agent to perform one action. Open Nodus on the boxed page and choose **Review action**. Check the displayed site, target and any proposed text before selecting **Approve once** or **Deny**.
3. Share another snapshot before the next request. Each accepted request consumes the previous snapshot even if you decline it. If an outcome is uncertain, inspect the page before retrying.

In manual mode, all six tools take the latest `snapshotId`.

- `browser_click` takes a `ref` for a non-submit button or ordinary same-origin link. Links use same-tab navigation. In manual mode, listed external HTTPS links require destination review. Open Nodus on the new page and approve a fresh snapshot to continue.
- `browser_fill` takes a `ref` and a `value` of up to 1,000 characters. It replaces ordinary text or search input content and fires an input event.
- `browser_jump` scrolls to a listed heading such as `[s2 h2] Details` or a control such as `[e3 button] Continue`. Pass the current `snapshotId` and `ref` (for example `s2`). This does not click, focus or follow the target. Take a fresh snapshot after each jump.
- `browser_search` takes a public `query` on HTTPS google.com or www.google.com. Under **Optional access**, enter an exact one-time query before enabling background reading to preapprove that search. Otherwise review the terms individually. Results need fresh review.
- `browser_scroll` takes signed `pixels` up to 2,000 in either direction.
- `browser_navigate` takes an absolute HTTP or HTTPS `url` on the current origin.

Never send secrets through these tools. The relay receives proposed values before approval. Website scripts can transmit edits immediately, open windows or redirect to another site, even from ordinary buttons. Same-origin checks apply to the initial destination. Do sensitive tasks manually. In manual mode, clicks, typing and navigation require foreground approval. The extension does not enforce a network sandbox.

## Firefox site access

If Firefox reports missing host permission, select the boxed tab, wait for the website to finish loading, close any old popup and click the Nodus toolbar icon on that page. Retry the preview before the request expires. Opening the sidebar or creating a background tab does not grant access to the new document.

### Browse across sites

With a remembered agent, open the selected HTTPS tab and choose **Browse across sites** in the sidebar or popup. Approve the optional browser prompt once. Browser access covers HTTPS websites across tabs until you remove it under **Website permissions**. Nodus authorizes the agent for just this box. Single-site reading remains available without that permission.

An action-enabled agent can search Google, follow ordinary HTTPS links in place, scroll, take fresh snapshots and try different queries. Searches on Amazon India and Flipkart use the site's own search. Buttons, edits and flagged links require review. A read-only key remains read-only. Sensitive page detection can pause the session. Websites may redirect or change state on a link visit, and signed-in content can reach the agent. Use a separate browser profile for untrusted tasks.

## Use a remembered agent directly

1. In the Codex session that started the relay, check that Nodus appears in the MCP tool list. Only one local agent process can own port 8787 at a time. If `browser_status` reports `port_busy`, close the other agent or standalone relay. Nodus retries every two seconds. A browser connection and a fresh page grant are still required.
2. On a normal web page, click the Nodus toolbar icon. Choose **Box this tab**, then **Read this site only until tab closes**. If you created a background tab, visit it and open the toolbar popup there first.
3. Ask the agent to summarize the boxed page using Nodus. Page text goes to the agent in MCP tool results. No manual text transfer is needed. The same button can answer a pending read and enable subsequent reads. Clicks and edits still need approval. Same-origin navigation and automatic reconnection with the same verified key preserve access.

If you prefer reviewing the first snapshot, use the manual flow below.

## Run a background session

1. Use the authenticated setup above. For scrolling, enable actions too. Box a normal webpage, keep it in the foreground and ask your agent to call `browser_snapshot` once and wait.
2. Preview the text in Nodus and choose **Share once**. Within two minutes, choose **Allow background reading**. Remembered agents need no extra code. For temporary connections, ask the agent for the first eight characters of the returned `snapshotId` and enter them under **Optional access** first.
3. Switch to another tab. Ask the agent to read or scroll the boxed document. The agent must continue calling MCP tools. Nodus does not run a separate agent loop. Both distance scrolling and jumps to listed targets use the same background permission. Every scroll or jump requires a fresh snapshot.
4. Use **Pause** to cancel pending requests and block further reads and actions. **Resume** allows fresh requests. **Stop & disconnect** releases the box and disconnects the relay without closing your tab. Already dispatched actions cannot be undone.

**Privacy** — In temporary mode the code confirms which snapshot you shared. It does not authenticate an individual agent. Any client holding the server token can request text, including newly loaded content, while the grant is active. Use a trusted machine and a dedicated token. Avoid enabling this on sensitive pages. Automatic checks for authentication, verification and payment fields are best effort. Website scripts may react to scrolling.

Active reading has no idle or absolute timeout. The two-minute setup offer and individual request deadlines still expire. Remembered agents can read the same origin in the boxed tab until you close or release it, stop access, explicitly disconnect or change agents. Moving to a new origin needs fresh consent in single-site mode. Browser permissions, sensitive-page checks, handoffs and task completion still apply. Temporary connections remain bound to the current document and their credential lifetime. If the browser suspends a page, operations can time out. The toolbar badge shows ON during background access, II when paused, and ? for a review request. **Recent activity** lists up to eight events for the current box without page text or input values.

## Hand off a task

Reload the updated extension, restart the local server and reconnect the MCP client. Use the authenticated setup above. These tools work even when browser actions are disabled.

- `box_request_help` accepts a single `reason` of `captcha`, `login`, `verification`, `payment` or `guidance`. It revokes background access and enters `waiting`.
- `box_status` reports `manual`, `running`, `paused`, `waiting` or `completed` when the selected extension is available. Wait for explicit user resumption before requesting another snapshot.
- `box_complete` reports task completion and locks the selection. **View results** focuses the tab. Release it before starting another task.

During background reads and scrolls, common CAPTCHA, password, verification and payment markers can trigger a handoff automatically. Detection is best effort, runs only on requests and does not solve challenges. Use **Take over** or click the alert to focus the tab. Sign in or complete verification directly on the site. **Resume agent in manual mode** permits a fresh reviewed snapshot. Tell the agent to continue if its client has stopped. Re-enable automatic reading separately.

### Check desktop alerts

1. Box a test page, connect the extension and switch to a different tab.
2. Ask the agent to call `box_request_help` with reason `guidance`. Check that focus stays put and the toolbar shows **!**.
3. Click the desktop alert or **Take over**. Confirm the agent cannot read the page until you resume. After resuming, ask it to check `box_status` and report completion with `box_complete`.

Firefox and Chromium builds request notification permission for reviews, handoffs, completion and navigation that ends background access. After navigation, open the boxed tab and review a fresh snapshot to continue. Desktop messages contain no site details or agent-provided text. Desktop delivery depends on browser and OS settings. Use the badge and panel if alerts are suppressed or on the experimental Safari target.

### Browser regression test

Run `pnpm exec playwright-core install --no-shell chromium` once, then `pnpm test:browser`. The headless test uses a temporary extension copy with a loopback host grant for a local fixture. Test the actual toolbar permission separately.

## Frontend stack

The extension uses WXT, vanilla TypeScript and Tailwind CSS. The planned website and dashboard will use Next.js App Router and Tailwind CSS, with shadcn/ui for components that need it.

## Development

- `pnpm --filter @nodus/extension dev` launches WXT development mode.
- `pnpm --filter @nodus/server dev` watches the local server.
- `pnpm format` formats source files.
- `pnpm check` runs Biome, type checks, tests and production builds.
