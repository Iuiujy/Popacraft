# Popa Core API

The first Popa backend slice is a Cloudflare Worker-compatible module backed by D1.

## Implemented routes

| Method | Route | Purpose |
| --- | --- | --- |
| GET | /health | Health check |
| POST | /v1/auth/register | Create an unverified account and queue a verification email |
| POST | /v1/auth/verify-email | Verify an email using a one-time token |
| POST | /v1/auth/login | Create a 30-day bearer session |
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

Registration encrypts one-time verification tokens with AES-GCM before storing them in D1. A scheduled Worker can deliver the outbox through the Resend HTTP API when RESEND_API_KEY and EMAIL_FROM are configured. Without those values, messages remain queued and are not reported as delivered. Never expose verification tokens in production responses. The OUTBOX_ENCRYPTION_KEY is a Worker secret; it is not committed to the repository.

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

Wrangler configuration is included for the Workers Free + D1 Free deployment. The API and Sipa portal share one Worker origin. The Worker cron runs every five minutes and safely skips delivery until the Resend provider is configured.


## File and external-link policy
Popacraft does not use R2 or any object-storage service. Player avatars are generated client-side from Minecraft skins; uploads are disabled. Server covers are HTTPS links hosted by the server owner. Resource and resource-pack entries store metadata plus external HTTPS URLs and optional QQ contact details. The API never fetches, proxies, caches, or scans linked files. The UI must show the destination domain and warn that downloads are supplied by the server owner.

## Remaining Step 3 external integrations
Microsoft account linking still requires registering an OAuth application and verifying the current official Microsoft/Minecraft authorization flow. Email delivery still requires a provider adapter; the internal outbox does not mean an email has been sent. Cloudflare resources remain uncreated and undeployed while deployment is paused.


## Microsoft / Minecraft identity linking
- Existing Popa accounts can start a Microsoft authorization-code + PKCE flow at GET /v1/auth/microsoft/start.
- The callback exchanges the authorization code, performs Xbox Live and XSTS authentication, then requests the Minecraft Java profile.
- Only the Minecraft Java profile UUID and display name are stored; Microsoft, Xbox, XSTS, and Minecraft access tokens are discarded.
- No Microsoft password is collected. A Microsoft public-client application registration is required before the flow can run.
- Configure MICROSOFT_CLIENT_ID as a Worker variable and use the configured MICROSOFT_REDIRECT_URI. The callback is bound to a short-lived, one-use state and PKCE verifier.
- GET /v1/me/identities lists linked identities; DELETE /v1/me/identities/minecraft unlinks the current account.

## Deployment secrets and external prerequisites
- Required for encrypted email queueing: OUTBOX_ENCRYPTION_KEY (base64-encoded 32-byte AES key, Worker secret).
- Required for actual email delivery: RESEND_API_KEY (Worker secret) and EMAIL_FROM (verified sender address variable).
- Required for Microsoft linking: MICROSOFT_CLIENT_ID (public client application ID variable). Register the exact redirect URI shown in wrangler.toml and enable XboxLive.signin.
- The repository contains no secret values. If an email provider or OAuth application is not configured, the related operation fails closed with an explicit status.
