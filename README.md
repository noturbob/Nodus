<div align="center">
  <img src="apps/extension/public/nodus.png" alt="" width="78">
  <h1>Nodus</h1>
  <p><strong>Give your AI agent one browser tab. Keep working in the others.</strong></p>
  <p>
    <a href="https://github.com/noturbob/Nodus/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/noturbob/Nodus/actions/workflows/ci.yml/badge.svg"></a>
    <img alt="Local preview" src="https://img.shields.io/badge/status-local_preview-096855">
    <img alt="Node.js 24 or newer" src="https://img.shields.io/badge/Node.js-24%2B-173D37">
  </p>
  <p><a href="#quick-start">Quick start</a> · <a href="docs/setup.md">Installation</a> · <a href="docs/mcp.md">MCP tools</a> · <a href="docs/troubleshooting.md">Troubleshooting</a> · <a href="CONTRIBUTING.md">Contribute</a></p>
</div>

Nodus connects **Codex or Claude Code** to a tab you choose in your desktop browser through the Model Context Protocol (MCP). Ask your agent to read a page, compare search results or find a video. Switch tabs while it works, review an action when prompted, or take over for a login.

<div align="center">
  <a href="docs/usage.md"><img src="docs/assets/nodus.gif" alt="Animated demo of boxing a YouTube tab, asking Codex for a recommendation and getting a video pick"></a>
  <p><em>21-second illustrated demo based on a Firefox session. <a href="docs/usage.md">Read the walkthrough</a> or <a href="video/storyboard.jpg">view the still storyboard</a>.</em></p>
</div>

## Quick start

This is a **local developer preview** distributed from source. Start with Firefox or Chrome, Node.js 24+, pnpm 12.28.0 and an installed Codex or Claude Code CLI. The local setup runs on the same computer as your browser.

### 1. Build the extension

```sh
git clone https://github.com/noturbob/Nodus.git
cd Nodus
pnpm install --frozen-lockfile
pnpm build:firefox
```

| Browser      | How to load the build                                                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Firefox 140+ | Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, then choose `apps/extension/.output/firefox-mv3/manifest.json`. Repeat after a Firefox restart. |
| Chrome 116+  | Run `pnpm build:chrome`. In `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the **folder** `apps/extension/.output/chrome-mv3`.          |

[Edge, Opera, Brave, Zen and experimental Safari setup →](docs/setup.md#load-a-desktop-build)

### 2. Connect one agent

Run **one** command from the repository root. Start with read-only access.

| Agent       | Register with the CLI     |
| ----------- | ------------------------- |
| Codex       | `pnpm setup:agent codex`  |
| Claude Code | `pnpm setup:agent claude` |

Paste the private key into **Nodus → Remember agent → Save and connect**. Keep it out of chat, screenshots and Git. Fully quit and reopen the CLI. It starts the local relay automatically. Only one process can own port `8787`.

For searches, clicks and scrolling, use `--actions` during setup. See [switching access levels](docs/setup.md#change-access-or-remove-an-agent) or [temporary pairing](docs/setup.md#pair-a-local-coding-agent-temporarily).

### 3. Test your first box

Open [Example Domain](https://example.com/), click the Nodus toolbar icon and select **Box this tab**. Ask the agent in your CLI:

> Use Nodus to check browser_status and read the boxed page once. What is the heading?

Open Nodus on that tab, select **Preview text locally**, inspect the text and choose **Share once**. Expect `boxed` and the heading **Example Domain**. Choose **Release tab** to end the session and leave the page open.

## Choose what the agent can do

| Mode                    | What happens                                                                                                                                                                                               |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Manual review**       | Preview each snapshot before sharing. Review proposed actions individually.                                                                                                                                |
| **Read this site only** | A remembered agent can read across pages on the same origin until the session ends. Action-enabled agents can also scroll and jump.                                                                        |
| **Browse across sites** | A remembered agent can read successive HTTPS sites in the box. With actions enabled it can search, follow ordinary links and start a YouTube Short. Buttons, edits and flagged links still require review. |

Look for the [colored tab label](docs/usage.md#identify-the-boxed-tab). Blue means boxed and green means the agent has background access. **Pause** blocks new work. **Stop & disconnect** releases the tab and stops the connection. Nodus can flag a CAPTCHA, login or payment step for you to handle.

> [!IMPORTANT]
> A box limits which tab Nodus targets. It shares your browser profile, cookies and signed-in sessions. Cross-site mode requests browser-wide HTTPS permission that persists until removed. Page content can reach your AI provider, and links can have side effects. Use a separate profile for unfamiliar tasks. [Read the privacy notice](docs/privacy.md).

## Documentation

| I want to…                                              | Guide                                                                  |
| ------------------------------------------------------- | ---------------------------------------------------------------------- |
| Connect, upgrade or revoke a local agent                | [Setup and pairing](docs/setup.md)                                     |
| Try a real task or take over from the agent             | [Boxed Mode walkthrough](docs/usage.md)                                |
| Understand tools, permissions and snapshot IDs          | [MCP reference](docs/mcp.md)                                           |
| Fix an offline browser, busy port or missing permission | [Troubleshooting](docs/troubleshooting.md)                             |
| Understand where data goes                              | [Architecture](docs/architecture.md) · [Privacy](docs/privacy.md)      |
| Run a remote pilot for a compatible web client          | [Hosted setup](docs/hosted.md)                                         |
| Develop, test or package Nodus                          | [Contributing](CONTRIBUTING.md) · [Release checklist](docs/release.md) |

Web chat clients cannot reach the local relay directly. Hosted mode requires a separate deployment, OAuth configuration and a dedicated extension build.

## License

Nodus uses the [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE). Contributions are accepted without a Contributor License Agreement (CLA). This custom license excludes Anthropic and Claude from its license grant. It is source-available and is not an OSI-approved open-source license. See [CONTRIBUTING.md](CONTRIBUTING.md).
