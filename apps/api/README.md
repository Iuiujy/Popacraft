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
| POST | /v1/servers/claims | Create a ten-minute server enrollment claim |
| POST | /v1/servers/claims/complete | Redeem a claim and issue a server credential once |
| POST | /v1/servers/credentials/rotate | Revoke prior server credentials and issue a replacement |
| GET | /v1/server/me | Validate a server credential and return its identity/scopes |

## Security properties

- Passwords use PBKDF2-HMAC-SHA-256 with a random per-account salt.
- Session, verification, server-claim, and server-credential tokens are stored as SHA-256 digests.
- Verification tokens expire after 15 minutes; server enrollment claims expire after 10 minutes.
- Server claim redemption uses a conditional update and inserts in one D1 batch to prevent replay.
- API responses are marked no-store; password hashes are never returned.\n- Registration, login, email verification, and server enrollment endpoints use D1-backed per-IP request windows (5 registration attempts or 10 attempts for the other protected actions per 15 minutes). The limiter trusts only Cloudflare's `CF-Connecting-IP`; missing IPs share a conservative bucket. This is a baseline throttle, not a substitute for edge abuse controls.
- The email outbox temporarily holds the one-time verification token for a future mail-delivery worker. It is internal data and must never be exposed through an API route; rows expire with the token.

## Request throttling\n\nMigration `0002_api_rate_limits.sql` adds the persistent rate-limit buckets. Buckets are keyed by a one-way digest of the endpoint and Cloudflare-provided client IP; raw IP addresses are not stored. Expired buckets for active keys are reset on their next request. A scheduled cleanup policy should be added before high-volume public launch to bound stale-key storage.\n\n## Email delivery boundary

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
