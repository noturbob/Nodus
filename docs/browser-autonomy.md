# Browser autonomy research

Study of Nodus at `05933ae`, 28 December 2026. The measurements below use local fixtures. The proposed changes have not shipped.

## Decision

Keep the user's Firefox tab and existing MCP integration. Give the extension responsibility for checking readiness, performing one authorized operation and verifying the result. Return the next usable observation in that same call. Let the agent choose the next goal. Start with reliable observation and recovery before adding multi-action plans.

There are two different kinds of autonomy. A browser executor can finish routine work while the user changes tabs. A task runner can continue making decisions even after the CLI exits. Nodus currently depends on the MCP client for decisions and the remembered CLI owns the relay. The first improvement fits the current product. The second needs a separately authorized, cancellable runner with a model provider, budget, lifecycle and explicit resume policy.

## What other systems actually do

| Evidence                                                                                                                                                                                                                                                                                             | Implication for Nodus                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Meta’s Muse announcement](https://about.fb.com/news/2026/09/introducing-muse-personal-ai-agent/) describes a personal VM, its own browser, continued work after closing the app and approval for sensitive operations.                                                                              | A persistent executor explains continuity. A dedicated browser has a different trust boundary from a person's signed-in tab. Meta does not specify its element matching or retry algorithm here. |
| [Browser Use migration guide](https://docs.browser-use.com/open-source/migrating) describes its newer persistent Python environment, where one model turn can do several operations.                                                                                                                 | Reduce model round trips with a bounded set of typed operations. Keep arbitrary model code out of the extension.                                                                                 |
| [Playwright locators](https://playwright.dev/docs/locators) resolve a current element on use. [Actionability checks](https://playwright.dev/docs/actionability) assess visibility, stability, event reception and enabled state.                                                                     | Resolve against fresh page state. Reconfirm the authorized destination and intent independently before dispatch.                                                                                 |
| [Playwright MCP](https://github.com/microsoft/playwright-mcp) provides structured observations and waits. In the installed Playwright 1.66.1 bundle, the click tool requests a snapshot on its response.                                                                                             | An action can return evidence for the next decision. Preserve the user's page-sharing scope when returning that evidence.                                                                        |
| [Stagehand observe](https://docs.stagehand.dev/v4/basics/observe) separates action discovery from execution. Its [v4 caching guide](https://docs.stagehand.dev/v4/best-practices/caching) cautions against personalized data and describes a hosted feature.                                         | Reuse matching strategies within a task. Avoid caching private page contents or treating cached results as fresh.                                                                                |
| [Anthropic computer use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool) describes the application loop that executes tools and returns observations. [WebMCP](https://developer.chrome.com/docs/ai/webmcp/compare-mcp) lets participating sites expose operations. | A host must continue the loop. Site tools are an optional future path with their own trust checks. Neither eliminates the need for browser controls on ordinary sites.                           |

## Evidence from the current code

REA 7.2.0 performed structure-only analysis of the built Firefox extension (two JavaScript files parsed) and a local copy of Playwright Core 1.66.1's `lib/coreBundle.js` (one parsed). Coverage is partial. The behavioral findings come from source inspection and tests. No private Muse implementation was inspected.

To repeat after building, run `rea analyze-javascript-application apps/extension/.output/firefox-mv3 --semantic-analysis structure-only`. Copy just the Playwright bundle to a separate temporary directory and repeat with that directory. Search the bundle for `_retryAction`, `targetLocator` and `setIncludeSnapshot`. The retry loop backs off for unmet preconditions. This does not establish that replaying a dispatched action is safe.

### Firefox latency

Run `NODUS_STUDY=1 python3 scripts/test-firefox.py` after the Firefox and server builds. The optional timing loop uses the existing temporary profile, background fixture, HTTP MCP, WebSocket relay, extension and returned text. Firefox 161.0.1 on Linux, one run, nearest-rank percentiles.

| Operation       | Calls | Median |    p95 |
| --------------- | ----: | -----: | -----: |
| Snapshot        |    40 | 4.3 ms | 5.7 ms |
| Jump to heading |    20 | 4.2 ms | 6.7 ms |
| Scroll back     |    20 | 4.0 ms | 5.0 ms |

This measures a small, loaded page after permission is granted. It excludes model turns, the second Codex thread, real navigation, human review and hosted transport. It does not measure remembered stdio performance or prove the cause of delays on live sites. Prioritize tracing those spans before replacing the relay.

### Dynamic pages

Run `node scripts/study-browser.mjs` after installing the Chromium test browser per [Contributing](../CONTRIBUTING.md). The script runs the actual page function on synthetic HTML in Chromium 161.0.8219.4. It bypasses extension transport and uses Playwright trial clicks without activating links.

- An unchanged link accepted a Nodus jump. Adding a CSS class, replacing the node with an identical clone or changing its href all produced `stale`. Playwright's role/name locator passed its trial for all four, including the changed destination. Name matching alone would regress protection.
- On 30, 150 and 600 links, the first reference after scrolling to the bottom still pointed at result zero. The final link had a reference only in the 30-link case. Median in-page extraction times were 0.8, 2.3 and 5.8 ms across 20 samples each. Cheap extraction can still yield the wrong controls.
- A hidden password field, hidden CAPTCHA marker and hidden card field each caused a handoff signal. An empty page returned an empty string. A custom button rendered as text without a usable reference. These are possible failure mechanisms, not diagnoses of any particular live site.

### Why recovery fails

1. [Page extraction](../apps/extension/page.ts) limits controls to 100 and snapshots to 8,000 characters. Controls above the viewport can consume the budget. References bind to node identity and full markup.
2. [The worker](../apps/extension/snapshot.ts) polls tab loading for up to roughly three seconds in cross-site reads. An empty result can end access. An earlier navigation event can cancel a pending read. A loaded tab can still be waiting for site data.
3. [The extension relay](../apps/extension/relay.ts) reduces empty action replies to `blocked`. [The protocol](../packages/protocol/src/index.ts) allows only done, blocked and unknown for actions. [The MCP adapter](../apps/server/src/mcp.ts) combines denial, invalidation and blocking in one error. A successful response confirms dispatch only.
4. [The server relay](../apps/server/src/relay.ts) has one request slot for observations, actions and box signals. An outstanding review can prevent a box status check. [Session holds](../apps/extension/session.ts) deliberately require the user to resume. Blind retries will not unblock them.

## Implementation order

### 1. Make failures explain themselves

Add a versioned response negotiated by both ends. Keep v1 behavior for older clients. Return a reason, dispatch state, permitted next step and optional fresh snapshot. Make read-only status available while a review is outstanding without adding a second action lane. Never expose tab IDs, raw URLs, form values or page text in diagnostic logs.

| Outcome                                | Allowed response                                                                                                       |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Loading or temporarily empty           | Wait within a deadline, then return a retryable observation status. Keep a valid grant only if scope remains verified. |
| Stale before dispatch                  | Refresh one observation. Re-resolve only if unique and equivalent.                                                     |
| Denied, paused or permission missing   | Stop. Give one concrete user instruction.                                                                              |
| Handoff                                | Return the reason and wait for explicit resume. Do not poll the user repeatedly.                                       |
| Dispatched but outcome unknown         | Observe if permitted. Never automatically repeat the action.                                                           |
| Unsupported control or ambiguous match | Explain what the agent cannot operate. Offer user takeover.                                                            |

Trace request receipt, worker dispatch, DOM ready, action dispatch, observed result and reply using local elapsed durations. Record review time separately. Measure client/model gaps at the client. Use opaque short-lived correlation IDs and opt-in aggregate metrics.

### 2. Return a useful viewport

Allocate references to visible controls first, then nearby controls. Keep a separate bounded heading index for long-distance jumps. Report truncation and scroll position. Make label-only controls explicitly non-actionable. Include role, name, nearby heading, disabled state and a local destination fingerprint. Keep raw query strings private. Keep strict checks for edits and approvals. Never reuse an old approval on a replacement node.

### 3. Act, wait and observe

Start with scrolling, heading jumps and approved search. Check the box, current verified owner, grant, scope and cancellation before dispatch and again before sharing. Wait for meaningful changes such as visible results or changed scroll position. Use a short-lived [MutationObserver](https://developer.mozilla.org/en-US/docs/Web/API/MutationObserver) with a deadline and worker-side cancellation. [Animation frames can pause in hidden tabs](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame). Do not depend on them or global network idle. A changed URL alone does not prove success.

Return a fresh snapshot and new one-use references in the same MCP response only if background sharing still applies. Manual review remains one share per approval. No post-action snapshot across revoked access, new unapproved origins or handoffs. For three successive actions with observations this reduces the ideal tool sequence from seven calls to four. It is a call-count projection, not a measured speedup.

### 4. Bound autonomy and verify it

Pilot a local operation such as finding a visible result across up to three scrolls. Stop at repeated state, cancellation, review, grant loss, unexpected navigation or deadline. No arbitrary scripts or generic click chains. Keep login, purchases, account changes and uncertain submissions under user control. Do not remove existing sensitive-field guards to reduce false positives. First verify whether a challenge is active, and keep uncertain sensitive pages blocked.

Avoid background screenshots via [captureVisibleTab](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/tabs/captureVisibleTab). It can capture the user's other active tab. Keep the Firefox-first text path.

### Acceptance tests

Replay a delayed results page, a 600-link feed, a replaced link, two identical labels, a changed destination, a real challenge and a lost response after dispatch. Test in foreground and background. Release or pause during every wait. Require zero wrong-tab accesses, zero automatic resubmissions and zero post-revocation shares. Keep trigger and approval checks on every operation.

Then compare ten runs per task on identical fixtures before and after. Track completion, p50/p95 wall time, model turns, tool calls, prompt count, repeated states and unknown outcomes. Validate with opt-in live smoke tests on a YouTube recommendation, Amazon product comparison and Krillion landing page. Treat unsupported game input as a separate capability gap. Do not promise game completion from navigation improvements alone.

## Firefox follow-up measurement

Run `NODUS_STUDY=1 python3 scripts/test-firefox.py` after building the extension. The local fixture alternates 20 trials per approach. Each trial reads the page, jumps to Details, checks the destination, scrolls back and checks the starting view. Both approaches use the current extension. The explicit approach requests two redundant snapshots, while the chained approach reuses the observations returned by jump and scroll.

| Approach             | MCP calls per trial | Median  | p95      |
| -------------------- | ------------------- | ------- | -------- |
| Explicit reads       | 5                   | 91.3 ms | 100.1 ms |
| Chained observations | 3                   | 73.2 ms | 79.7 ms  |

This run saved two MCP calls and about 18 ms of median local time. The test includes the HTTP MCP server, relay and Firefox in a background tab. It excludes model inference, external websites and human approval time. It measures the cost of redundant reads on this build. It cannot establish how much faster a particular agent will complete a real task.
