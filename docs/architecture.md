# How Nodus works

The default deployment runs on the same computer as the browser. The agent requests each step through MCP. The extension decides whether to run it, request review or hand control back.

```mermaid
flowchart LR
    A[Codex or Claude Code] <-->|MCP over stdio| B[Local Nodus relay]
    B <-->|Loopback WebSocket| C[Extension worker]
    D[Popup or sidebar] <-->|Consent and status| C
    C <-->|Top frame| E[Selected tab]
```

The diagram shows [remembered setup](setup.md#remember-a-local-coding-agent). Temporary pairing and standalone diagnostics use HTTP MCP. [Hosted mode](hosted.md) is a separate deployment with a remote trust boundary.

## Boxed Mode

The extension stores one tab ID locally. Switching tabs never retargets a request. A user can box an existing page or create a background Google tab. Selection, agent authentication, browser host permissions and permission to share content are separate checks.

A box shares the browser profile. Site scripts can redirect, react to user input or open other windows. Nodus does not transfer control to those windows. The worker invalidates old snapshot references on navigation and stops on release or tab closure.

## Local transport

The extension worker owns a single opt-in WebSocket. Fastify checks for a Chromium, Firefox or Safari extension origin and the shared versioned subprotocol before upgrading. These checks do not authenticate a device. Keep the listener on loopback and require authenticated pairing before introducing remote commands.

After the server sends `ready`, the worker sends `ping` every 20 seconds and expects `pong` within eight seconds. The server expires silent sockets after 60 seconds. Unrecognized frames end the connection. Reconnect delays double from one second up to 30 seconds. A one-minute Chrome alarm wakes a suspended worker to recover an enabled session. The popup and side panel share status through session storage.

## HTTP MCP status

Each POST to `/mcp` uses a stateless Streamable HTTP transport. The local server checks the loopback Host and rejects requests carrying Origin. These restrictions do not authenticate clients.

Concurrent status calls share one pending probe. A single extension answers a request ID with `idle` or `boxed` from session storage. Correlate responses to the same socket and ID, expire after three seconds and discard late replies. A disconnect or second connection ends the probe. The agent cannot specify a tab ID or submit arbitrary JavaScript.

## Reviewed snapshots

The HTTP server exposes `browser_snapshot` only for a matching configured bearer token. The tool accepts no tab IDs or selectors. One pending read binds a random request ID to one WebSocket for at most 45 seconds. A second connection, client cancellation or disconnect ends the read.

Only the extension's own UI can trigger a preview. The background context checks the selected foreground tab and injects a bundled top-frame extractor. It holds the first preview in memory and sends only that text after approval. Session storage carries the request ID, never the preview. A release, tab close, detected navigation or relay loss cancels the pending request. This is a manual approval flow. Authenticated device pairing is still required before autonomous access.

## Approved actions

Standalone HTTP actions require a bearer token and `NODUS_ALLOW_ACTIONS=1`. Local CLI integrations use `--actions`. The extension validates each command independently. Manual mode requires foreground review followed by explicit approval.

A shared snapshot grants one attempt against its bound tab. The isolated top frame holds element references and rechecks the page URL, base URL, node identity, eligibility, markup and label at execution. Releasing the box, detected navigation, connection loss or a new request invalidates the grant. An action result reports dispatch, never a guarantee that the site completed the operation. Interrupted requests must not be replayed automatically.

## Background reading

An explicit local opt-in after a manually shared snapshot binds an in-memory grant to the tab, the isolated document marker, the exact URL and the current connection. The snapshot ID prefix is a confirmation step, not proof of agent identity. All holders of the local bearer token share this authority.

Background access supports snapshots, scrolling, jumps and exact preapproved Google searches. Cross-site mode also allows repeated searches, listed HTTPS links, current-site home navigation and playback of the current YouTube Short. The link check uses URL and label heuristics. It cannot guarantee that a GET is free of side effects. Buttons, flagged links and text edits go through foreground review. The injected function checks the document marker, URL, expiry, operation and sensitive-page indicators before proceeding. The worker verifies the request and grant again before returning data. Manual actions retain the foreground checks. These document restrictions apply to temporary sessions. Remembered sessions use the origin and reconnection rules below. An interrupted action is never automatically replayed.

The UI receives a session-storage projection with mode, deadline, notices and bounded event metadata. Only the worker holds the grant. Neither the popup nor the side panel can restore it from storage.

## Human handoff

Actions, snapshots, help and completion share one pending slot. A read-only box status probe has a separate slot with a three-second timeout so it can finish during review. It cannot approve or cancel a pending action. A matching socket, request ID and reply type are required. Only the extension UI can resume a waiting task. Help and completion discard the grant and outstanding references before presenting an alert. Waiting survives navigation. Completion requires releasing the selection. The worker restores a stored hold only for the same selected tab and keeps automatic access disabled during the hold.

Desktop alerts use fixed messages. Notification clicks recheck the current alert ID and selected tab before requesting focus. A click grants no access. No arbitrary agent text or page contents are included in the alert.

## Local pairing

The launcher owns a loopback listener. A single connected extension can initiate an in-memory registration. Each registration gets a fresh device ID, an eight-digit code and a five-minute deadline. Five failed attempts cancel the registration. Claiming a code consumes it and binds one pending HTTP request to the issuing socket. The extension must approve its request ID before the original deadline or 60 seconds, whichever comes first. The six-digit terminal number helps the user recognize the claim. The client name is not verified.

Only the claiming terminal receives the random 32-byte bearer credential. The extension receives pairing state and expiry. The MCP route checks the credential on every request and associates pending calls with a revocation signal. A single paired connection can use only the tools enabled at startup. Static server tokens disable pairing to avoid overlapping grants. Status remains accessible locally without a credential.

Registration is temporary. Disconnect, additional browser connections, explicit revocation, launcher exit and expiry invalidate the grant. Revocation cannot reverse an action already dispatched. The local model assumes a trusted machine and a trusted relay. Temporary pairing is independent of hosted OAuth and remembered device keys.

## Remembered local agent

The installed MCP command runs over stdio. Each agent process owns one loopback WebSocket listener. This mode registers neither HTTP MCP nor pairing routes. The local agent has the tools selected during setup, even when the extension is offline. Only one process can own port 8787 at a time. If the port is occupied, tool discovery stays available and browser_status reports port_busy. Nodus retries binding every two seconds without connecting to the other listener. Closing stdin closes the MCP server and listener.

Setup generates a random 256-bit secret with an agent and scope prefix. The CLI configuration contains only the executable, checkout path, client and scope. The user transfers the key once to extension local storage. A fresh challenge and browser nonce bind two direction-specific HMAC-SHA256 proofs to each connection. The server attaches the socket only after validating the browser proof. The worker requires the relay proof before accepting ready or any tool frames. A remembered connection cannot downgrade to temporary pairing.

The key authenticates local possession. It cannot distinguish other processes with access to the same user files. The key is long-lived and unencrypted at rest. Loopback WebSocket payloads are not encrypted. This development mode assumes a trusted local account and checkout. It is unsuitable for a remote relay.

Automatic reconnect persists only by opt-in. The selected tab remains in session storage, and explicit disconnect clears the active sharing grant and pending review. Browser restart does not restore tab selection. Forgetting a key removes the extension copy only.

## Background approval

After a verified handshake, the worker marks snapshots received over that socket as remembered. Sharing a preview creates a two-minute offer with a fresh random approval ID. The popup sends that ID back only when the user chooses **Allow background reading**. A different snapshot, stale popup, tab change or disconnect invalidates the approval. Temporary sessions still use the snapshot prefix. An unclaimed offer does not survive a reconnect.

When a tab update ends background access, the worker posts a fixed notification and a toolbar badge. Opening the notification focuses the selected tab. The next document requires fresh review.

## In-page navigation

Snapshots expose up to 50 simple text headings with separate section references and up to 100 controls within the existing text and traversal limits. A jump scrolls a referenced element into view. The worker accepts only the latest snapshot for the selected tab. The injected code rechecks the document, URL, node identity, eligibility, label and markup. Automatic link jumps and link navigation may recover a redrawn anchor only when a unique eligible direct child of the same parent has the original label, destination and target. A changed destination, ambiguous match or replacement during manual approval fails closed. A heading reference cannot be used to click or fill.

A jump uses the same review and background rules as distance scrolling. Scroll handlers on the site can still react. The agent receives no arbitrary selector or script execution capability.

## Readiness and action responses

The worker gives visible elements priority within the snapshot budget, then includes content below and controls above. It waits for a loading tab or temporarily empty document with bounded backoff (about 2.4 seconds). Expiry returns without revoking a still-valid grant for an empty document. Sensitive markers still trigger handoff. The wait never retries an action.

The server sets `observe` on eligible action requests. An automatic scroll or jump can include a fresh snapshot. Cross-site navigation and search require a navigation event before the worker can share a new page in that response. The worker rechecks the active request, grant, scope and connection. If the page changed while reading, discard the result. Manual review returns dispatch status alone.

An `observed` response must match the pending action socket, request ID and embedded snapshot ID. A new snapshot replaces previous references. Older peers continue to use status-only replies.

## Direct page access

The worker assigns a fresh connection ID after a remembered agent completes authentication. Direct consent requires the current ID, the selected foreground tab and a visible document. The injected function checks for sensitive fields before anchoring the grant. With no pending read, activation returns a local acknowledgment and no page text. With a pending snapshot it fulfills only that specific request. The worker rechecks the request, connection, selection and navigation state before accepting the result. An explicit disconnect ends the grant. Origin changes end single-site grants. This path does not authorize pending actions.

## Tab lifetime

An active grant has no idle or wall-clock expiry. For remembered agents the worker stores the selected tab ID, exact origin or the HTTPS permission pattern, paused flag and device key fingerprint in browser session storage. Every automatic page invocation checks the origin inside the page before reading. Navigation invalidates snapshot references. In cross-site mode the worker checks the optional host permission and the injected reader checks HTTPS eligibility. Single-site mode requires a new grant on origin changes. Browser host permissions remain separate.

After worker suspension or an unexpected connection loss, only a verified connection with the same device key can recover access. A paused tab stays paused. Pending operations, snapshot references and preapproved search terms are discarded. Explicit disconnect, release, browser restart, closing the tab, handoff or completion end access. The setup offer, per-request deadlines and temporary pairing lifetime remain independent.

### Bounded scans and handoffs

A find request runs inside the extension against one approved tab. The first pass verifies the supplied snapshot. Later passes verify the scan ID, document location and base URL. Each advance waits 120 ms before another inspection. An unchanged vertical position stops the scan. A navigation or lost grant ends it without replay. The relay receives only the final observation or an outcome. The scan has no durable queue and cannot resume after a disconnect.

Sensitive-page checks run on each pass. Hidden empty placeholders can be ignored. Password fields, verification frames and payment controls still require caution. Detection is heuristic. Reviewed key events target the original field and remain outside the automatic browsing path.
