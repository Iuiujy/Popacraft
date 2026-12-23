# Popa Core API

The first Popa backend slice is a Cloudflare Worker-compatible module backed by D1.

## Implemented routes

| Method | Route | Purpose |
| --- | --- | --- |
| GET | /health | Health check |
| POST | /v1/auth/register | Create an offline username/password account and issue a session immediately (no email) |
| POST | /v1/auth/verify-email | Retired; returns 410 EMAIL_AUTH_DISABLED |
| POST | /v1/auth/login | Sign in with offline username/password (legacy email identifier accepted only for existing accounts) |
| POST | /v1/auth/logout | Revoke the current session |
| GET | /v1/me | Read the authenticated account profile |
| GET/PATCH | /v1/me/profile | Read/update display name and bio; avatar is skin-derived |
| GET | /v1/me/sessions | List active sessions |
| DELETE | /v1/me/sessions/:id | Revoke one session |
| POST | /v1/me/sessions/revoke-others | Revoke all other sessions |
| GET | /v1/servers | List public server directory entries |
| GET/PATCH | /v1/servers/:id/settings | Read/update owner-controlled service switches and external links |
| GET/POST | /v1/servers/:id/resources | List/create server-provided external resource links |
| DELETE | /v1/servers/:id/resources/:resourceId | Remove an external resource link |
| POST | /v1/servers/claims | Create a ten-minute server enrollment claim |
| POST | /v1/servers/claims/complete | Redeem a claim and issue a server credential once |
| POST | /v1/servers/credentials/rotate | Revoke prior server credentials and issue a replacement |
| GET | /v1/server/me | Validate a server credential and return its identity/scopes |

## Tapa / Sipa / Pepa routes

| Method | Route | Purpose |
| --- | --- | --- |
| GET/PATCH | /v1/me/privacy | Read/update profile, online, last-seen, friend-request, and message visibility |
| GET | /v1/friends | List friends plus incoming/outgoing requests |
| POST | /v1/friends/requests | Send a friend request by account ID or username |
| POST | /v1/friends/requests/:id/accept | Accept an incoming request |
| POST | /v1/friends/requests/:id/decline | Decline an incoming request |
| POST | /v1/friends/requests/:id/cancel | Cancel an outgoing request |
| DELETE | /v1/friends/:accountId | Remove a friendship |
| GET/POST | /v1/blocks | List or create directional blocks |
| DELETE | /v1/blocks/:accountId | Unblock an account |
| POST | /v1/conversations/direct | Create or reuse an allowed one-to-one conversation |
| GET | /v1/conversations | List the current account's conversations and unread counts |
| GET/POST | /v1/conversations/:id/messages | Paginated offline message history / send an idempotent message |
| POST | /v1/conversations/:id/read | Update the current member's read cursor |
| DELETE | /v1/messages/:id | Soft-delete the sender's own message |
| POST | /v1/messages/:id/reports | Report a message |
| POST | /v1/presence/heartbeat | Update the account's short-lived presence |
| GET | /v1/presence/:accountId | Read presence subject to privacy rules |
| GET | /v1/profiles/:accountIdOrUsername | Read a public/friends-visible profile |
| GET/POST | /v1/feed, /v1/posts | Read the Tapa feed / publish a text-only post |
| DELETE | /v1/posts/:id | Delete the author's own post |
| POST | /v1/posts/:id/reports | Report a post |
| GET | /v1/servers | Search public Pepa listings by query, version, loader, region, and tag |
| GET | /v1/servers/:id | Read a published server listing and external resource links |
| GET/PATCH | /v1/servers/:id/settings | Owner-only directory metadata, external links, and feature switches |
| GET/POST/DELETE | /v1/me/server-favorites/:id | Add/remove a server favorite; GET collection at /v1/me/server-favorites |
| POST | /v1/me/recent-servers/:id | Record a private, self-reported recent visit; GET collection at /v1/me/recent-servers |
| POST | /v1/servers/:id/report | Report a published server; three open reports automatically move it to review |
| GET | /v1/moderation/*-reports | Moderator-only report queues |
| PATCH | /v1/moderation/*-reports/:id | Moderator review, dismissal, takedown, or message/post removal |
| POST | /v1/moderation-appeals | Appeal a moderation action affecting the current account or owned content |
| GET | /v1/moderation/appeals | Moderator-only appeal queue |
| PATCH | /v1/moderation/appeals/:id | Moderator review/accept/reject of an appeal |

### Social and discovery invariants
- Blocks are checked in both directions for friend requests, conversations, and message access. Blocking removes an existing friendship and cancels pending requests.
- Message and post bodies are bounded; message client nonces make retries idempotent. D1 stores messages for offline retrieval and pagination; it is not a realtime event bus.
- Presence is a short-lived heartbeat with privacy-gated online and last-seen visibility.
- Tapa feed posts are text-only. No image, avatar, attachment, or file upload exists.
- Public server listings require a server claimed through the server-side component, owner-enabled directory visibility, and a published listing state.
- Server covers and downloads are external HTTPS links; Popacraft does not fetch, proxy, cache, scan, or host those files.
- Moderation roles are granted only through a controlled D1 administrative operation; there is no public role-grant API. Every moderation decision is written to moderation_actions. A successful appeal of a server suspension can restore the listing; deleted message/post bodies are not recoverable after removal, so appeals are review records rather than a content-restoration promise.

## Security properties

- Passwords use PBKDF2-HMAC-SHA-256 with a random per-account salt.
- Session, verification, server-claim, and server-credential tokens are stored as SHA-256 digests.
- Verification tokens expire after 15 minutes; server enrollment claims expire after 10 minutes.
- Server claim redemption uses a conditional update and inserts in one D1 batch to prevent replay.
- API responses are marked no-store; password hashes are never returned.
- Registration, login, email verification, and server enrollment endpoints use D1-backed per-IP request windows (5 registration attempts or 10 attempts for the other protected actions per 15 minutes). The limiter trusts only Cloudflare's `CF-Connecting-IP`; missing IPs share a conservative bucket. This is a baseline throttle, not a substitute for edge abuse controls.
- The email outbox temporarily holds the one-time verification token for a future mail-delivery worker. It is internal data and must never be exposed through an API route; rows expire with the token.

## Request throttling

Migration `0002_api_rate_limits.sql` adds the persistent rate-limit buckets. Buckets are keyed by a one-way digest of the endpoint and Cloudflare-provided client IP; raw IP addresses are not stored. Expired buckets for active keys are reset on their next request. A scheduled cleanup policy should be added before high-volume public launch to bound stale-key storage.

## Email delivery boundary

No email vendor or paid email service is configured. Registration creates an internal outbox item, but a delivery adapter must be added before a deployed service can send verification messages. Do not expose the token in production responses as a workaround.

## Free-first deployment policy

This source code and its tests do not create Cloudflare resources, enable R2, deploy a Worker, upgrade a plan, or configure a billing method. Deployment is deliberately blocked until the account plan and free-tier limits have been verified. The intended target is Workers Free + D1 Free only.

Cloudflare documents D1 Free allowances of 5 million rows read/day, 100,000 rows written/day, and 5 GB total storage, with up to 10 databases. When daily read/write limits are exceeded, D1 requests fail until the UTC reset; the application must not upgrade automatically. See:
- https://developers.cloudflare.com/d1/platform/pricing/
- https://developers.cloudflare.com/workers/platform/pricing/

## Local checks

Run from the repository root:

```sh
node --test apps/api/test/*.test.mjs
python3 -m unittest apps/api/test/schema_test.py
node --check apps/api/src/index.mjs
```

No Wrangler config is included yet. The project will use Cloudflare's currently recommended CLI workflow after the free account state and deployment method are confirmed.


## File and external-link policy
Popacraft does not use R2 or any object-storage service. Player avatars are generated client-side from Minecraft skins; uploads are disabled. Server covers are HTTPS links hosted by the server owner. Resource and resource-pack entries store metadata plus external HTTPS URLs and optional QQ contact details. The API never fetches, proxies, caches, or scans linked files. The UI must show the destination domain and warn that downloads are supplied by the server owner.

## Remaining Step 3 external integrations
Microsoft account linking still requires registering an OAuth application and verifying the current official Microsoft/Minecraft authorization flow. Email delivery still requires a provider adapter; the internal outbox does not mean an email has been sent. Cloudflare resources remain uncreated and undeployed while deployment is paused.


## Microsoft / Minecraft identity linking
- Existing Popa accounts can start a Microsoft authorization-code + PKCE flow at GET /v1/auth/microsoft/start.
- The callback exchanges the authorization code, performs Xbox Live and XSTS authentication, then requests the Minecraft Java profile.
- Only the Minecraft Java profile UUID and display name are stored; Microsoft, Xbox, XSTS, and Minecraft access tokens are discarded.
- No Microsoft password is collected. A Microsoft confidential Web client application registration is required before the flow can run.
- Configure MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET as a Worker variable. The callback URI is defined in wrangler.toml and the OAuth flow is bound to a short-lived one-use state and PKCE verifier.
- GET /v1/me/identities lists linked identities; DELETE /v1/me/identities/minecraft unlinks the current account.

## Encrypted email delivery
- Verification tokens are AES-GCM encrypted before being stored in the D1 outbox.
- A Worker scheduled event polls the outbox every five minutes and uses Resend only when RESEND_API_KEY and EMAIL_FROM are configured.
- Without provider credentials, queued messages are not marked delivered. Registration returns an explicit provider-not-configured state.
- OUTBOX_ENCRYPTION_KEY is a base64-encoded 32-byte Worker secret. RESEND_API_KEY is also a Worker secret. EMAIL_FROM must be a verified sender address.
- The repository contains no secret values. No email is claimed to have been sent unless the provider confirms success.

## Free-plan capacity behavior
- D1 and Workers are configured without R2 or other object storage.
- The Worker returns SERVICE_BUSY with Retry-After for recognized D1 quota/busy failures and does not auto-upgrade or retry in a quota-amplifying loop.
- Workers Free daily request limits and D1 read/write/storage quotas still apply. The UI displays service-busy errors; no paid-plan upgrade is triggered.


## Initial moderator bootstrap
There is deliberately no public role-grant endpoint. After the owner has registered and verified a Popa account, grant the first administrator through an authenticated Cloudflare D1 administrative SQL operation, substituting the verified account ID and a current Unix-millisecond timestamp:

```sql
INSERT INTO account_roles (account_id, role, created_at)
VALUES ('<verified-account-id>', 'administrator', <unix-ms-now>);
```

Do not grant moderator roles based on a username supplied by a client. Record the operator and reason in the project operations log. Remove the role with a separate reviewed D1 operation if access must be revoked.
