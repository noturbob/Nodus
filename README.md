# Nodus

Nodus is a browser extension project for giving an AI agent access to one user-approved tab through MCP or REST.

**Batch 02.5** includes a Manifest V3 popup and side panel, a local Fastify WebSocket relay and a shared protocol version. Agent connections and browser control are planned. See the [architecture and roadmap](docs/architecture.md).

## Local setup

Use Node.js 24 or newer and pnpm 12.28.0. Run from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build:all
node scripts/check-browsers.mjs
pnpm --filter @nodus/server start
```

Visit http://127.0.0.1:8787/health to check the server. Set PORT in your shell to override the default.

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

## Try Boxed Mode locally

1. Open the popup on a website. Choose **Box this tab** or enter an HTTPS address and select **Open new boxed tab**. The new tab opens in the background.
2. Open the side panel and switch tabs. **View boxed tab** returns you to the selection.
3. **Release tab** clears the selection and keeps the page open. Closing the selected tab clears it too.

This preview remembers one tab ID in Chrome session storage. It requests `storage`, `sidePanel` and `alarms` (for connection recovery). It cannot read page content or give an agent control. Tab selection alone does not enforce website restrictions or isolate cookies.

## Test the local relay

Start the server on the default port and select **Connect** in the popup. The side panel should also show **Local relay connected**. Stop the server to see the retry state, then restart it. **Disconnect** cancels retries without releasing the selected tab. The opt-in resets when Chrome restarts.

The extension uses `ws://127.0.0.1:8787/relay` even if you override the server port. Only the protocol version and heartbeat frames are exchanged. No tab IDs, page data or credentials are sent. Relay connectivity is separate from agent authorization.

## Frontend stack

The extension uses WXT, vanilla TypeScript and Tailwind CSS. The planned website and dashboard will use Next.js App Router and Tailwind CSS, with shadcn/ui for components that need it.

## Development

- `pnpm --filter @nodus/extension dev` launches WXT development mode.
- `pnpm --filter @nodus/server dev` watches the local server.
- `pnpm format` formats source files.
- `pnpm check` runs Biome, type checks, tests and production builds.
