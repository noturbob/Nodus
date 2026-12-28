# Troubleshooting Nodus

Ask the agent to call `browser_status` first. When it returns `boxed`, call `box_status`. These checks separate the CLI connection, browser connection and permission to work on the page.

## Connection checklist

| Symptom                              | What to do                                                                                                                                                                                            |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nodus is missing or shows zero tools | Check that the registered checkout still exists. Fully quit and restart the configured CLI. In Codex, check `/mcp`. Read-only setup has five tools and actions setup has thirteen.                    |
| MCP is connected but `offline`       | The CLI can start without a browser. Load the extension, open Nodus and click **Connect**. For remembered mode confirm that the extension has the matching key. Allow up to 30 seconds for reconnect. |
| `port_busy` or “relay port is busy”  | Close the previous Nodus CLI session or standalone server. Remembered mode retries every two seconds. Restart a temporary launcher after the port is free.                                            |
| `multiple`                           | Disconnect extra browser profiles or duplicate extension installs. Keep one connected extension.                                                                                                      |
| `timeout`                            | Bring the browser to the foreground. Check the extension is enabled and reconnect. Retry the status call before sending an action.                                                                    |
| `idle`                               | Open an ordinary webpage and choose **Box this tab**.                                                                                                                                                 |
| `boxed` with `manual`                | The tab is selected. Preview a pending snapshot or enable background reading from the foreground tab.                                                                                                 |
| `paused`, `waiting` or `completed`   | Resume a paused task. For a handoff, take over first and resume in manual mode. Release a completed box before starting over.                                                                         |

## Common fixes

**Which backend should I run?** Remembered mode starts its own relay when you open the configured CLI. Temporary mode starts one with `pnpm pair`. Only standalone HTTP mode needs a separate server. On Linux, `ss -ltnp 'sport = :8787'` can help identify the listener. Check its owner before closing anything.

**Missing host permission.** Focus the selected tab, wait for loading to finish and click the Nodus toolbar icon on the webpage. A sidebar alone cannot grant temporary access. Browser settings, extension pages and protected sites may block scripting. For a remembered agent crossing sites, review [HTTPS access](usage.md#browse-across-sites).

**The extension disappeared after restarting Firefox.** Reload the built manifest as a temporary add-on. If the install lost its key, follow [agent setup](setup.md#change-access-or-remove-an-agent). If the scripting API is missing, rebuild, remove the outdated temporary add-on and load the new manifest.

**The agent lost access after navigation.** Check **Recent activity**. A single-site grant ends on an origin change. Temporary grants are tied to one document. Cross-site mode requires eligible HTTPS pages. Interrupted reads and sensitive fields can stop background access. Recheck the current page before granting it again.

**A page keeps loading.** Open the same URL in an unboxed tab in the same profile. Compare any consent, sign-in or verification prompts. A failed snapshot alone cannot identify a bot check. If the page works but the agent cannot interact, see [tool limitations](mcp.md#a-reliable-request-sequence).

**A click or edit was interrupted.** Inspect the page before trying again. Take a new snapshot and use its current references. A previous action may already have reached the website.

Still stuck? Follow the [bug report checklist](../CONTRIBUTING.md#report-a-bug). Never include a device key, token, pairing code or private page content.
