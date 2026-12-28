# Desktop pilot 0.1.0

**Release state** — [GitHub desktop beta](https://github.com/noturbob/Nodus/releases/tag/v0.1.0-beta.1) with unsigned builds. No store submission, public hosting, independent audit or native Safari signing has been completed.

## Build and verification

From a clean checkout with Node 24+, pnpm 12.28.0 and Python 3.10+, leave NODUS_ORIGIN unset. Install dependencies with `pnpm install --frozen-lockfile`. Run `pnpm release:local`. The release command builds all targets, validates the manifests and writes archives and SHA256SUMS to artifacts/. It packages tracked source files, so check for private files and uncommitted changes first. For a reviewer rebuilding from the source ZIP without Git, run `pnpm build:all` after installation. Firefox output is apps/extension/.output/firefox-mv3/.

- Run `pnpm audit --prod`, `pnpm exec playwright-core install --no-shell chromium`, `node scripts/test-actions.mjs` and `node scripts/test-dashboard.mjs`. The dashboard test uses a simulated account API. The Chromium Google fixture intercepts requests and grants test origins in a temporary copy.
- With desktop Firefox installed, run `pnpm test:firefox`. This starts a temporary Firefox profile, test-only extension copy and loopback fixture. The test adds fixture permissions and drives the UI. Test the unmodified build manually with the toolbar to confirm activeTab behavior.
- Run `web-ext lint --source-dir apps/extension/.output/firefox-mv3`. The desktop minimum is Firefox 140. Android 140 lacks the data collection declaration supported in Android 142. Leave Android distribution disabled. Check the [Firefox manifest reference](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/browser_specific_settings).
- Verify the ZIP hashes with `cd artifacts && sha256sum -c SHA256SUMS`. Load the actual local builds before release. Edge and Safari build checks do not exercise those browsers. Test Opera with the Chromium build. Safari requires Xcode conversion, platform review and signing.
- Run a hosted pilot separately following [hosted setup](hosted.md). Validate tenant boundaries, revocation during pending requests, OAuth scopes, proxy logging, network throttling and account deletion. Keep hosted builds out of the local store package.

## Store listing draft

**Nodus — Boxed browser control for an AI agent**

Connect an MCP agent to one tab you choose. Review page text before sharing, allow background reading and scrolling, or take over when a site needs you. Cross-site access allows ordinary link visits, searches and starting a YouTube Short. Site buttons and edits require review. A new boxed tab opens Google. Release the box to keep using the page yourself.

Requires the local Nodus companion, Node.js and a compatible MCP client. The desktop pilot supports setup with Codex CLI or Claude Code. It does not automate CAPTCHAs, provide a sandbox for website scripts, or control every browser surface.

## Permission and reviewer notes

- activeTab and scripting allow the toolbar to run the bundled page reader in the selected top frame. Cross-site mode requests optional HTTPS access on supported browsers. Verify denial, removal, and box isolation before submission. All executable scripts are bundled.
- The `tabGroups` permission lets Firefox and Chromium label and color the selected tab’s group. Verify that release removes the marker and existing groups are preserved. Safari builds omit this permission.
- storage holds connection preferences, session state and optional device credentials. alarms support recovery. notifications and the sidebar present requests while another tab is active.
- Website content goes to the connected agent after review or during an enabled document grant. Review [the privacy notice](privacy.md) against the final binary and publish a public URL with the publisher's contact and deletion process.
- For a local reviewer without an agent account, install the companion dependencies and run `pnpm pair check`. Connect the extension, pair, compare numbers, approve and confirm tool discovery. For interactive use, run `pnpm pair codex --actions` with a configured Codex CLI. Use a harmless page, preview a snapshot, decline an action, then stop. See [temporary pairing](setup.md#pair-a-local-coding-agent-temporarily).

## Security review and release gates

The repository tests cover forged or replayed local proofs, expired pairing, session isolation, stale targets, URL boundaries, intervention holds, wrong OAuth audience, missing scopes, wrong clients, access revocation and dashboard callback replay. Local extension origins are pattern-checked, not proof of publisher identity. Remembered keys authenticate possession. Device secrets are readable by processes with profile or database access. Keep those files private. Temporary pairing assumes trusted local software. A page may redirect, open a window or transmit data in response to input. Sensitive-field detection is best effort. The one-tab boundary limits extension commands and does not constrain website scripts.

Review these residual risks independently before public distribution. Run `pnpm store:preview` with Chromium installed to capture two 1280×800 listing previews of the built UI under artifacts/. Review them and provide a support contact, public privacy URL and reviewer instructions. Sign in through each publisher portal. Keep credentials out of source archives and reviewer notes. Check each store's current disclosures. For Chrome follow [the publisher checklist](https://developer.chrome.com/docs/webstore/publish). For Firefox use the desktop ZIP and matching source archive at [AMO Developer Hub](https://addons.mozilla.org/developers/). Use the relevant publisher portals for Edge and Opera. Only a publisher can accept terms and authorize listing or release.

## Repository social preview

The [1280 × 640 social preview](assets/social-preview.png) is separate from the store screenshots. A repository administrator can upload it under **Settings → General → Social preview**. Committing the file alone does not set the GitHub link preview.
