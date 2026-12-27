# Nodus architecture

Batch 0 contains an offline popup and a loopback health endpoint. Both import the protocol version from the shared TypeScript package.

## Planned command flow

An MCP or REST client authenticates to the hosted gateway. The gateway routes a validated command over an outbound extension WebSocket. The extension checks the local grant before sending a command to the bound document.

## Boxed Mode

Offer **Open new boxed tab** by default and **Box this tab** for existing work. Bind one agent to one tab. Resolve the tab locally and never follow changes to the active tab. Request approval for new origins and consequential actions. Browser profile storage remains shared.

Keep ordinary DOM interactions in the background. If a page freezes, report the interruption. On CAPTCHA or login, suspend agent reads and writes, notify the user and wait for explicit resume. Revalidate the document and refresh element references before continuing. End the grant on tab closure or revocation. Never replay an uncertain submission.

## Delivery order

Build the connection UI, authenticated relay and MCP adapter first. Add tab isolation before enabling actions. Follow with background execution, human handoff, public OAuth onboarding, REST credentials and release testing.

## Batch 02 local transport

The extension worker owns a single opt-in WebSocket. Fastify checks for a Chromium, Firefox or Safari extension origin and the shared versioned subprotocol before upgrading. These checks do not authenticate a device. Keep the listener on loopback and require authenticated pairing before introducing remote commands.

After the server sends `ready`, the worker sends `ping` every 20 seconds and expects `pong` within eight seconds. The server expires silent sockets after 60 seconds. Unrecognized frames end the connection. Reconnect delays double from one second up to 30 seconds. A one-minute Chrome alarm wakes a suspended worker to recover an enabled session. The popup and side panel share status through session storage.

## Batch 03 read-only MCP

Each POST to `/mcp` uses a stateless Streamable HTTP transport. The local server checks the loopback Host and rejects requests carrying Origin. These restrictions do not authenticate clients.

Concurrent status calls share one pending probe. A single extension answers a request ID with `idle` or `boxed` from session storage. Correlate responses to the same socket and ID, expire after three seconds and discard late replies. A disconnect or second connection ends the probe. Agent requests never provide a tab ID or executable action.

## Batch 04 reviewed snapshots

The HTTP server exposes `browser_snapshot` only for a matching configured bearer token. The tool accepts no tab IDs or selectors. One pending read binds a random request ID to one WebSocket for at most 45 seconds. A second connection, client cancellation or disconnect ends the read.

Only the extension's own UI can trigger a preview. The background context checks the selected foreground tab and injects a bundled top-frame extractor. It holds the first preview in memory and sends only that text after approval. Session storage carries the request ID, never the preview. A release, tab close, detected navigation or relay loss cancels the pending request. This is a manual approval flow. Authenticated device pairing is still required before autonomous access.

## Batch 05 approved actions

The bearer token and the server's NODUS_ALLOW_ACTIONS opt-in control MCP discovery. The extension independently validates the command and requires a foreground review followed by an explicit approval. Its loopback connection still assumes a trusted machine. There is no unattended action mode.

A shared snapshot grants one attempt against its bound tab. The isolated top frame holds element references and rechecks the page URL, base URL, node identity, eligibility, markup and label at execution. Releasing the box, detected navigation, connection loss or a new request invalidates the grant. An action result reports dispatch, never a guarantee that the site completed the operation. Interrupted requests must not be replayed automatically.

## Batch 06 background reading

An explicit local opt-in after a manually shared snapshot binds an in-memory grant to the tab, the isolated document marker, the exact URL and the current connection. The snapshot ID prefix is a confirmation step, not proof of agent identity. All holders of the local bearer token share this authority.

Background access supports snapshots, scrolling, jumps and exact preapproved Google searches. Cross-site mode also allows repeated searches, listed HTTPS links and current-site home navigation. The link check uses URL and label heuristics. It cannot guarantee that a GET is free of side effects. Buttons, flagged links and text edits go through foreground review. The injected function checks the document marker, URL, expiry, operation and sensitive-page indicators before proceeding. The worker verifies the request and grant again before returning data. Manual actions retain the foreground checks. These document restrictions apply to temporary sessions. Remembered sessions use the origin and reconnection rules below. An interrupted action is never automatically replayed.

The UI receives a session-storage projection with mode, deadline, notices and bounded event metadata. Only the worker holds the grant. Neither the popup nor the side panel can restore it from storage.

## Batch 07 human handoff

Authenticated box signals share the relay's single pending request slot. A matching socket, request ID and reply type are required. Only the extension UI can resume a waiting task. Help and completion discard the grant and outstanding references before presenting an alert. Waiting survives navigation. Completion requires releasing the selection. The worker restores a stored hold only for the same selected tab and never restores an automatic grant.

Desktop alerts use fixed messages. Notification clicks recheck the current alert ID and selected tab before requesting focus. A click grants no access. No arbitrary agent text or page contents are included in the alert.

## Batch 08 local pairing

The launcher owns a loopback listener. A single connected extension can initiate an in-memory registration. Each registration gets a fresh device ID, an eight-digit code and a five-minute deadline. Five failed attempts cancel the registration. Claiming a code consumes it and binds one pending HTTP request to the issuing socket. The extension must approve its request ID before the original deadline or 60 seconds, whichever comes first. The six-digit terminal number helps the user recognize the claim. The client name is not verified.

Only the claiming terminal receives the random 32-byte bearer credential. The extension receives pairing state and expiry. The MCP route checks the credential on every request and associates pending calls with a revocation signal. A single paired connection can use only the tools enabled at startup. Static server tokens disable pairing to avoid overlapping grants. Status remains accessible locally without a credential.

Registration is temporary. Disconnect, additional browser connections, explicit revocation, launcher exit and expiry invalidate the grant. Revocation cannot reverse an action already dispatched. The local model assumes a trusted machine and a trusted relay. Hosted OAuth, persistent device accounts and multi-agent routing are outside this implementation.

## Batch 08.5 remembered local agent

The installed MCP command runs over stdio. Each agent process owns one loopback WebSocket listener. This mode registers neither HTTP MCP nor pairing routes. The local agent has the tools selected during setup, even when the extension is offline. Only one process can own port 8787 at a time. If the port is occupied, tool discovery stays available and browser_status reports port_busy. Nodus retries binding every two seconds without connecting to the other listener. Closing stdin closes the MCP server and listener.

Setup generates a random 256-bit secret with an agent and scope prefix. The CLI configuration contains only the executable, checkout path, client and scope. The user transfers the key once to extension local storage. A fresh challenge and browser nonce bind two direction-specific HMAC-SHA256 proofs to each connection. The server attaches the socket only after validating the browser proof. The worker requires the relay proof before accepting ready or any tool frames. A remembered connection cannot downgrade to temporary pairing.

The key authenticates local possession. It cannot distinguish other processes with access to the same user files. The key is long-lived and unencrypted at rest. Loopback WebSocket payloads are not encrypted. This development mode assumes a trusted local account and checkout. It is unsuitable for a remote relay.

Automatic reconnect persists only by opt-in. The selected tab remains in session storage, and explicit disconnect clears the active sharing grant and pending review. Browser restart does not restore tab selection. Forgetting a key removes the extension copy only.

## Batch 09 background approval

After a verified handshake, the worker marks snapshots received over that socket as remembered. Sharing a preview creates a two-minute offer with a fresh random approval ID. The popup sends that ID back only when the user chooses **Allow background reading**. A different snapshot, stale popup, tab change or disconnect invalidates the approval. Temporary sessions still use the snapshot prefix. An unclaimed offer does not survive a reconnect.

When a tab update ends background access, the worker posts a fixed notification and a toolbar badge. Opening the notification focuses the selected tab. The next document requires fresh review.

## Batch 10 in-page navigation

Snapshots expose up to 50 simple text headings with separate section references and up to 100 controls within the existing text and traversal limits. A jump scrolls a referenced element into view. The worker accepts only the latest snapshot for the selected tab. The injected code rechecks the document, URL, node identity, eligibility, label and markup. Replaced targets consume the snapshot and fail without automatically retrying. A heading reference cannot be used to click or fill.

A jump uses the same review and background rules as distance scrolling. Scroll handlers on the site can still react. The agent receives no arbitrary selector or script execution capability.

## Direct page access

The worker assigns a fresh connection ID after a remembered agent completes authentication. Direct consent requires the current ID, the selected foreground tab and a visible document. The injected function checks for sensitive fields before anchoring the grant. With no pending read, activation returns a local acknowledgment and no page text. With a pending snapshot it fulfills only that specific request. The worker rechecks the request, connection, selection and navigation state before accepting the result. An explicit disconnect ends the grant. Origin changes end single-site grants. This path does not authorize pending actions.

## Tab lifetime

An active grant has no idle or wall-clock expiry. For remembered agents the worker stores the selected tab ID, exact origin or the HTTPS permission pattern, paused flag and device key fingerprint in browser session storage. Every automatic page invocation checks the origin inside the page before reading. Navigation invalidates snapshot references. In cross-site mode the worker checks the optional host permission and the injected reader checks HTTPS eligibility. Single-site mode requires a new grant on origin changes. Browser host permissions remain separate.

After worker suspension or an unexpected connection loss, only a verified connection with the same device key can recover access. A paused tab stays paused. Pending operations, snapshot references and preapproved search terms are discarded. Explicit disconnect, release, browser restart, closing the tab, handoff or completion end access. The setup offer, per-request deadlines and temporary pairing lifetime remain independent.
