# Hosted Nodus pilot

Use one host, one Fastify process and a persistent private SQLite volume. Keep both application ports on loopback. This is a deployment template for a controlled pilot. Production use still needs provider testing, abuse controls at ingress and operational review.

## Identity provider

Use a trusted OpenID Connect issuer over HTTPS with discovery, PKCE S256 and a JWKS endpoint. Register separate clients for the dashboard, ChatGPT and Claude. Configure a consistent user subject across the clients, since a pairwise or different subject will not match the device owner. Use only end-user authorization-code grants for the agent clients. Disable client credentials for this audience.

- Dashboard is a confidential client. Allow `https://YOUR-HOST/account/callback` and the openid scope. Configure the provider to accept client_secret_post.
- For ChatGPT, register the callback shown by its connector setup and use a predefined OAuth client. Follow [OpenAI authentication guidance](https://developers.openai.com/plugins/build/auth).
- For Claude, allow `https://claude.ai/api/mcp/auth_callback` as described in [Claude's remote connector guide](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp).
- Configure resource/audience `https://YOUR-HOST/mcp` and issue access JWTs of type `at+jwt`, signed with RS256 or ES256. Require iss, sub, aud, iat, exp, client_id and space-delimited scope. Grant browser.read and optionally browser.actions. Keep access tokens short lived. Configure refresh at the provider where supported. A provider emitting opaque tokens, generic JWT types or only azp needs configuration changes.
- The issuer hosts OAuth authorization server metadata and login. Nodus serves protected resource metadata at `/.well-known/oauth-protected-resource` and its `/mcp` suffix. Registration, account recovery and MFA are delegated to the issuer.

## Run

1. Install Node 24+ and pnpm 12.28.0. Run `pnpm install --frozen-lockfile` and `pnpm check`. Use a dedicated unprivileged service account and a directory readable only by that account for the database. Protect database backups like credentials.
2. Supply the hosted variables in .env.example through the service manager. Set PORT=8790 for Fastify. Set at least one agent client ID. Keep the origin and issuer fixed for the database lifetime. Run `pnpm hosted`. Run `pnpm dashboard` separately with PORT=3000, without the identity secrets.
3. Set NODUS_ORIGIN to the public HTTPS origin with no trailing slash in Caddy's environment. Point DNS at this host and run Caddy with deploy/Caddyfile. Preserve Host and extension Origin headers. Disable logging of request bodies, cookies, tokens, callback queries and WebSocket URLs. Apply request and connection limits at your edge. Verify HTTPS, WSS and `/health` before inviting anyone.
4. Build the extension separately with e.g. `NODUS_ORIGIN=https://YOUR-HOST pnpm build:firefox`. Only this origin is compiled in. Local builds cannot use hosted keys. Open the dashboard, sign in and enroll a device. Copy its one-time display key into **Remember agent** and confirm the destination. A lost key requires revocation and re-enrollment.
5. In the selected provider's connector UI enter the remote MCP URL shown by the dashboard, configure the registered OAuth client and authorize the same account. Keep agent client secrets in the provider configuration. Never paste device keys in chat. Start with browser_status, then manually review a snapshot on a harmless test page. Test denial, revocation, cross-account isolation and reconnect before enabling actions. Only clients with both enrollment permission and browser.actions can discover action tools.

Signing out ends the dashboard session. Revoke the device to end relay access, forget it in the extension and revoke provider consent to invalidate refresh credentials. A replacement device on the same client and account can still receive requests from outstanding valid OAuth sessions. SQLite stores the current device secret and account mapping. Login sessions and active relay connections are in memory. Restarting requires fresh login and tab permissions.
