# Nodus

Nodus is a browser extension project for giving an AI agent access to one user-approved tab through MCP or REST.

**Batch 01** includes a Chrome Manifest V3 popup and side panel, a local Fastify health endpoint and a shared protocol version. Agent connections and browser control are planned. See the [architecture and roadmap](docs/architecture.md).

## Local setup

Use Node.js 24 or newer and pnpm 12.28.0. Run from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm --filter @nodus/server start
```

Visit http://127.0.0.1:8787/health to check the server. Set PORT in your shell to override the default.

In Chrome, open chrome://extensions, enable Developer mode, click **Load unpacked** and select `apps/extension/.output/chrome-mv3`. Reload the extension after rebuilding. Chrome 116 or newer is required.

## Try Boxed Mode locally

1. Open the popup on a website. Choose **Box this tab** or enter an HTTPS address and select **Open new boxed tab**. The new tab opens in the background.
2. Open the side panel and switch tabs. **View boxed tab** returns you to the selection.
3. **Release tab** clears the selection and keeps the page open. Closing the selected tab clears it too.

This preview remembers one tab ID in Chrome session storage. It requests only `storage` and `sidePanel`. It cannot read page content or give an agent control. Tab selection alone does not enforce website restrictions or isolate cookies.

## Frontend stack

The extension uses WXT, vanilla TypeScript and Tailwind CSS. The planned website and dashboard will use Next.js App Router and Tailwind CSS, with shadcn/ui for components that need it.

## Development

- `pnpm --filter @nodus/extension dev` launches WXT development mode.
- `pnpm --filter @nodus/server dev` watches the local server.
- `pnpm format` formats source files.
- `pnpm check` runs Biome, type checks, tests and production builds.
