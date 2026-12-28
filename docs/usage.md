# Working in a boxed tab

[Setup](setup.md) · [MCP tools](mcp.md) · [Troubleshooting](troubleshooting.md)

## Try Boxed Mode locally

1. Open the popup on a website. Choose **Box this tab** or select **Open new boxed tab**. The new tab opens google.com in the background.
2. Open the side panel and switch tabs. **View boxed tab** returns you to the selection.
3. **Release tab** clears the selection and keeps the page open. Closing the selected tab clears it too.

A box follows the selected tab ID even when you switch windows. The agent only receives text after you approve sharing or grant background access.

## Identify the boxed tab

On supported Firefox and Chromium builds, Nodus puts an ungrouped, unpinned tab in a colored group. The label stays visible as you switch tabs.

| Tab label             | Meaning                                                    |
| --------------------- | ---------------------------------------------------------- |
| Blue · Nodus · Boxed  | Selected for manual review                                 |
| Green · Nodus · AI    | Background access enabled, including time between requests |
| Gray · Nodus · Paused | New requests blocked                                       |
| Orange · Nodus · Help | Take over and resume manually                              |
| Purple · Nodus · Done | Review the result and release the tab                      |

Existing groups and pinned tabs keep their layout. When grouping is unavailable, look for **BOX** on the Nodus toolbar icon in the selected tab during manual mode. Pin the extension icon to keep badges visible.

**Release tab** and **Stop & disconnect** remove the original single-tab group. Adding another tab to a group never grants access to that tab. If you rename the group or add tabs, Nodus leaves the modified group in place. Browsers can also restore a group after restart without restoring access. Check the Nodus panel for the current session state. You can safely ungroup a leftover marker.

## Try the video demo

1. [Connect a remembered agent](setup.md#remember-a-local-coding-agent) with `--actions`. Open YouTube Home in a profile whose recommendations you are comfortable sharing.
2. Box that tab. Keep it visible while choosing **Browse across sites** and reviewing the optional browser prompt. This permits navigation beyond YouTube. Choose manual review if you only want to share one snapshot.
3. Ask the CLI the following question.

> Use Nodus to look through the recommendations in this tab. Pick one video and tell me its title, channel and why you chose it. Stay on YouTube. Leave the video unplayed.

4. Switch to another tab. Check **Recent activity** in the sidebar. The available titles depend on what the page has loaded. A direct video URL may be absent.
5. Return with **View boxed tab**. To end access, choose **Release tab**. To remove the broader browser permission too, open **Website permissions → Remove HTTPS access**.

## Review an action

1. Open a harmless test page in the foreground, box it, and share a snapshot. A snapshot includes a `snapshotId` and references such as `[e1 textbox] Query`.
2. Ask the agent to perform one action. Open Nodus on the boxed page and choose **Review action**. Check the displayed site, target and any proposed text before selecting **Approve once** or **Deny**.
3. Share another snapshot before the next request. Each accepted request consumes the previous snapshot even if you decline it. If an outcome is uncertain, inspect the page before retrying.

## Firefox site access

If Firefox reports missing host permission, select the boxed tab, wait for the website to finish loading, close any old popup and click the Nodus toolbar icon on that page. Retry the preview before the request expires. Opening the sidebar or creating a background tab does not grant access to the new document.

### Browse across sites

With a remembered agent, open the selected HTTPS tab and choose **Browse across sites** in the sidebar or popup. Approve the optional browser prompt once. Browser access covers HTTPS websites across tabs until you remove it under **Website permissions**. Nodus authorizes the agent for just this box. Single-site reading remains available without that permission.

An action-enabled agent can search Google, follow ordinary HTTPS links in place, scroll, take fresh snapshots and try different queries. Searches on Amazon India and Flipkart use the site's own search. The agent can start the visible YouTube Short once. Site buttons, edits and flagged links require review. A read-only key remains read-only. Sensitive page detection can pause the session. Websites may redirect or change state on a link visit, and signed-in content can reach the agent. Use a separate browser profile for untrusted tasks.

## Use a remembered agent directly

1. In the Codex session that started the relay, check that Nodus appears in the MCP tool list. Only one local agent process can own port 8787 at a time. If `browser_status` reports `port_busy`, close the other agent or standalone relay. Nodus retries every two seconds. A browser connection and a fresh page grant are still required.
2. On a normal web page, click the Nodus toolbar icon. Choose **Box this tab**, then **Read this site only until tab closes**. If you created a background tab, visit it and open the toolbar popup there first.
3. Ask the agent to summarize the boxed page using Nodus. Page text goes to the agent in MCP tool results. No manual text transfer is needed. The same button can answer a pending read and enable subsequent reads. Clicks and edits still need approval. Same-origin navigation and automatic reconnection with the same verified key preserve access.

If you prefer reviewing the first snapshot, use the manual flow below.

## Run a background session

1. Connect an [authenticated agent](setup.md). For scrolling, enable actions too. Box a normal webpage, keep it in the foreground and ask your agent to call `browser_snapshot` once and wait.
2. Preview the text in Nodus and choose **Share once**. Within two minutes, choose **Allow background reading**. Remembered agents need no extra code. For temporary connections, ask the agent for the first eight characters of the returned `snapshotId` and enter them under **Optional access** first.
3. Switch to another tab. Ask the agent to read or scroll the boxed document. The agent must continue calling MCP tools. Nodus does not run a separate agent loop. Both distance scrolling and jumps to listed targets use the same background permission. An automatic scroll or jump can return a new snapshot directly. The agent can use it for the next action without a separate read.
4. Use **Pause** to cancel pending requests and block further reads and actions. **Resume** allows fresh requests. **Stop & disconnect** releases the box and disconnects the relay without closing your tab. Already dispatched actions cannot be undone.

**Privacy** — In temporary mode the code confirms which snapshot you shared. It does not authenticate an individual agent. Any client holding the server token can request text, including newly loaded content, while the grant is active. Use a trusted machine and a dedicated token. Avoid enabling this on sensitive pages. Automatic checks for authentication, verification and payment fields are best effort. Website scripts may react to scrolling.

Active reading has no idle or absolute timeout. The two-minute setup offer and individual request deadlines still expire. Remembered agents can read the same origin in the boxed tab until you close or release it, stop access, explicitly disconnect or change agents. Moving to a new origin needs fresh consent in single-site mode. Browser permissions, sensitive-page checks, handoffs and task completion still apply. Temporary connections remain bound to the current document and their credential lifetime. If the browser suspends a page, operations can time out. The toolbar badge shows ON during background access, II when paused, and ? for a review request. **Recent activity** lists up to eight events for the current box without page text or input values.

## Hand off a task

A handoff returns control to you. Help and completion tools are available even with read-only credentials.

- `box_request_help` accepts a single `reason` of `captcha`, `login`, `verification`, `payment` or `guidance`. It revokes background access and enters `waiting`.
- `box_status` reports `manual`, `running`, `paused`, `waiting` or `completed` when the selected extension is available. Wait for explicit user resumption before requesting another snapshot.
- `box_complete` reports task completion and locks the selection. **View results** focuses the tab. Release it before starting another task.

During background reads and scrolls, common CAPTCHA, password, verification and payment markers can trigger a handoff automatically. Detection is best effort, runs only on requests and does not solve challenges. Use **Take over** or click the alert to focus the tab. Sign in or complete verification directly on the site. **Resume agent in manual mode** permits a fresh reviewed snapshot. Tell the agent to continue if its client has stopped. Re-enable automatic reading separately.

### Check desktop alerts

1. Box a test page, connect the extension and switch to a different tab.
2. Ask the agent to call `box_request_help` with reason `guidance`. Check that focus stays put and the toolbar shows **!**.
3. Click the desktop alert or **Take over**. Confirm the agent cannot read the page until you resume. After resuming, ask it to check `box_status` and report completion with `box_complete`.

Firefox and Chromium builds request notification permission for reviews, handoffs, completion and navigation that ends background access. If navigation ends access, open the boxed tab and review a fresh snapshot to continue. Desktop messages contain no site details or agent-provided text. Desktop delivery depends on browser and OS settings. Use the badge and panel if alerts are suppressed or on the experimental Safari target.

## Find something further down a page

Enable background reading on the boxed tab. Try asking your agent to “Find the returns policy on this page. Stop if scrolling stalls and summarize what you can see.”

The agent can jump directly to a listed heading or use `browser_find` for up to three downward scrolls per call. It can use the returned snapshot immediately. If the site presents a verification challenge, complete it yourself and resume the box.
