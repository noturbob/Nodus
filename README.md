# Nodus

Nodus is a browser extension project for giving an AI agent access to one user-approved tab through MCP or REST.

**Batch 0** includes a Chrome Manifest V3 popup, a local Fastify health endpoint and a shared protocol version. Agent connections and browser control are planned. See the [architecture and roadmap](docs/architecture.md).

## Local setup

Use Node.js 24 or newer and pnpm 12.28.0. Run from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm --filter @nodus/server start
```

Visit http://127.0.0.1:8787/health to check the server. Set PORT in your shell to override the default.

In Chrome, open chrome://extensions, enable Developer mode, click **Load unpacked** and select `apps/extension/.output/chrome-mv3`. Open the popup to see the disconnected state. The popup works offline and requests no browser permissions.

## Frontend stack

The extension uses WXT, vanilla TypeScript and Tailwind CSS. The planned website and dashboard will use Next.js App Router and Tailwind CSS, with shadcn/ui for components that need it.

## Development

- `pnpm --filter @nodus/extension dev` launches WXT development mode.
- `pnpm --filter @nodus/server dev` watches the local server.
- `pnpm format` formats source files.
- `pnpm check` runs Biome, type checks, tests and production builds.
