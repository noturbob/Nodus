# Nodus privacy notice

For support, privacy questions or deletion requests, email [bobbyanthenrao@gmail.com](mailto:bobbyanthenrao@gmail.com). Please leave out device keys, passwords and private page content.

Nodus connects a selected browser tab to an AI agent. Only connect agents you trust and avoid sensitive pages. The current extension packages use a relay on your computer. Local transport does not make a cloud-based AI agent private.

## What leaves the browser

A connected relay receives connection status, tab selection status, request IDs and results. A snapshot can include website text, headings, labels, link destinations and personal details visible on the page. Manual mode lets you preview the snapshot before sharing. With a remembered agent, **Read this site only until tab closes** authorizes automatic sharing, including any pending read, without a preview. The extension skips several classes of hidden and sensitive inputs, but it cannot reliably identify every secret. Untrusted page text may also try to influence your agent.

After you enable background access, subsequent snapshots of that document can include new text without another preview. Active reading has no time limit. A remembered agent can read new pages on the same origin in that tab and reconnect automatically with the same device key. Session storage retains the tab ID, origin, paused state and a device key fingerprint for recovery. Close or release the tab, explicitly disconnect or stop sharing to end access. In single-site mode a different origin needs approval. **Browse across sites** lets Nodus read signed-in content on successive HTTPS sites in one boxed tab and share it automatically. The optional browser permission covers all HTTPS tabs and persists until removed in Website permissions. The agent's grant ends separately. Action-enabled agents can follow links and send repeated queries to Google, Amazon India or Flipkart without preview. Link visits may change account state even when a URL appears harmless. Temporary connections stay limited to the current document. A held task needs manual intervention. Desktop notifications use fixed messages.

In cross-site mode an action-enabled agent can also start a YouTube Short, including a muted start if audible playback is blocked. The playback state can be included in a snapshot.

The relay handles proposed actions, including the agent's search terms and proposed form entries. Approved actions can transmit information directly to the website. Exact search preapproval permits sending that query once to Google. Website scripts may respond immediately to scrolling, typing or clicking. Newly opened boxes load Google. The extension does not control how Google, destination sites or AI providers retain information.

## Storage and deletion

The extension uses session storage for tab selection, status, temporary pairing and recent activity. Preview text stays in memory. A remembered grant can be recovered from session metadata after worker suspension. Remembering an agent stores its key and reconnect preference in extension local storage. The local setup command also saves a private key file and registers the agent command. The local relay processes requests in memory without a page history database.

Use **Stop & disconnect** to stop sharing and release the tab. **Forget agent** removes the browser copy of a remembered key. Remove the MCP entry and local key file as described in [agent removal](setup.md#change-access-or-remove-an-agent). These steps cannot recall data already sent to agents or websites. Consult their deletion settings separately.

## Optional hosted builds

Only a specially configured build can enable a remote device key. The confirmation names the service receiving shared data. The operator can process page text, queries, commands, results and connection metadata. Transport uses HTTPS and WSS, and the operator can see the data. The pilot database retains the subject identifier, selected client, device name, creation time and device secret until revocation. The service stores dashboard sessions in memory for up to one hour. Revoke the device in the dashboard, forget the key in the extension and remove authorization at the identity provider. Operator backups, upstream providers and access logs require separate retention policies.

The repository contains no advertising or analytics integration. Before operating a public hosted service, publish operator identity, privacy contact, retention and deletion instructions for that deployment.
