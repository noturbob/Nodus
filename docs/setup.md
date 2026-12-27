# Install and connect Nodus

[Quick start](../README.md#quick-start) · [Use a box](usage.md) · [Troubleshooting](troubleshooting.md)

Use a trusted checkout and an installed Codex or Claude Code CLI. Choose one connection method per machine at a time.

| Method            | Best for                                       | What starts the relay         |
| ----------------- | ---------------------------------------------- | ----------------------------- |
| Remembered agent  | Everyday use and cross-site browsing           | The configured CLI on startup |
| Temporary pairing | A single session without permanent CLI changes | The pairing launcher          |
| Standalone HTTP   | Local diagnostics and integration work         | You start the server manually |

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

## Change access or remove an agent

To switch between read-only and actions, remove the old configuration first. Repeating setup generates a new key.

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

## Update an existing installation

1. Close the CLI that owns the relay. Keep the checkout at the same path.
2. Update the checkout, run `pnpm install --frozen-lockfile` and repeat your browser build command.
3. Reload the extension in your browser’s extension manager. If the temporary install disappeared, load the manifest again.
4. Restart the CLI. Reconnect and box a page. An ordinary rebuild does not require key rotation. If the browser lost the saved key, follow the removal and setup steps above.

## Standalone HTTP diagnostics

Use this section only with the standalone server. The remembered CLI uses stdio and does not expose an HTTP MCP endpoint. Run `pnpm --filter @nodus/server build` first.

For standalone diagnostics, run `pnpm --filter @nodus/server start` and select **Connect** in the popup. The side panel should also show **Local relay connected**. Stop the server to see the retry state, then restart it. **Disconnect** cancels retries without releasing the selected tab. The opt-in resets when Chrome restarts.

The extension uses `ws://127.0.0.1:8787/relay` even if you override the server port. The relay exchanges a protocol version, heartbeats, request IDs and selection status. Page text crosses the relay only after one-time approval or during an enabled background session. The extension never sends tab IDs or the MCP bearer token. Relay connectivity is separate from agent authorization.

## Check status over MCP

Click **Connect** and run `pnpm mcp:status` in another terminal. This uses the MCP SDK without changing CLI configuration.

For optional status-only registration, run the following once and start a new session. Remove this entry with `codex mcp remove nodus` before configuring another mode.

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

For manual HTTP actions, set `NODUS_ALLOW_ACTIONS=1` on the server process as well as configuring the bearer token. Remove the temporary CLI entry with `codex mcp remove nodus` when finished.
