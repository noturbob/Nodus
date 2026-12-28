# Contributing to Nodus

Start with the [local setup](docs/setup.md) and [architecture](docs/architecture.md). Use a test browser profile with harmless fixture data.

## Report a bug

Include your OS, browser version, Nodus commit, agent CLI, pairing method, access mode and minimal steps. Describe what you expected and what actually happened. Include sanitized `browser_status` and `box_status` results when available. Redact personal tabs, URLs, prompts, codes, keys, page text and account information.

For a suspected security issue, use GitHub’s private vulnerability reporting option if enabled. Otherwise ask the maintainer for a private channel without posting sensitive details. Revoke any exposed keys immediately.

## Make a change

1. Fork the repository and create a branch for one change. Use Node.js 24+ and pnpm 12.28.0.
2. Run `pnpm install --frozen-lockfile` from the repository root.
3. Run `pnpm dev:firefox` or `pnpm dev:chrome` for extension development. Use `pnpm --filter @nodus/server dev` only for standalone server work. Keep port 8787 free for the chosen mode.
4. Add regression coverage for changed behavior. Update the relevant guide and UI labels together.
5. Run the checks below. In the pull request, describe the behavior, permissions affected, tests run and any untested browser targets.

## Verification

| Command                                                 | Coverage                                                                               |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `pnpm check`                                            | Biome, type checking, tests and builds                                                 |
| `pnpm build:all` then `node scripts/check-browsers.mjs` | Desktop manifests and build outputs                                                    |
| `pnpm exec playwright-core install --no-shell chromium` | One-time Chromium test dependency                                                      |
| `pnpm test:browser`                                     | Chromium actions, permissions and session behavior with test fixtures                  |
| `pnpm test:firefox`                                     | Firefox smoke test after building Firefox, with desktop Firefox and Python 3 installed |
| `pnpm test:dashboard`                                   | Dashboard against a simulated account API                                              |

Test real permission prompts separately. Browser fixtures use temporary extension copies with extra permissions. For changes to browsing, verify that switching tabs keeps the original target, releasing the box cancels pending requests, denial blocks the action, and handoffs stop automatic access. Confirm that a stale snapshot cannot drive a new action.

## Project map

- `apps/extension` contains the WXT extension, TypeScript worker, page extraction and Tailwind UI.
- `apps/server` contains the local launchers, Fastify relay, MCP tools and hosted service.
- `apps/dashboard` contains the Next.js dashboard for hosted devices.
- `packages/protocol` defines shared limits and message contracts.
- `scripts` contains browser tests, packaging and store preview tools.

Keep credentials, browser profiles, logs and generated release archives out of commits. Use the [release checklist](docs/release.md) for packaging.

## License and contributions

Nodus uses the MIT + NO CLAUDE License (MITNC-1.0). By submitting a contribution, you agree that it may be distributed under this license. You keep ownership of your contribution. Nodus does not require a Contributor License Agreement (CLA). Review Section 2 of the license before contributing. In particular, contributors and downstream licensees may not knowingly provide the Work or derivatives to an Excluded Party. This custom license is source-available and is not OSI-approved.

Please only contribute work you have the right to submit. Include any third-party license notices required by code or assets you add.
