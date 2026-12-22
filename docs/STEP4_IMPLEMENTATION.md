# Step 4 implementation plan — Tapa / Sipa / Pepa

Step 4 builds the community and discovery layer on top of Popa identity. Cloudflare deployment is explicitly paused: this step is source, migrations, tests, and local UI work only. No Cloudflare resources, paid services, email vendor, DNS, or public deployment are created.

## Delivery slices

### 4.1 Tapa social foundation
- Account-scoped privacy preferences with safe defaults.
- Friend requests with explicit accept/decline/cancel and duplicate-request protection.
- Blocking takes precedence over friendship and messaging; blocks must prevent new requests and direct messages in either direction.
- Direct conversations and persisted messages with membership checks, bounded message size, pagination, and report hooks.
- MVP delivery is persisted/offline-capable API polling. Do not use D1 as a realtime message bus; evaluate Durable Objects/WebSocket separately before enabling realtime.

### 4.2 Pepa discovery
- Server directory entries are separate from server credentials and require owner verification/claim before trusted status.
- Search/filter by supported game version, loader, tags, and status.
- Favorites and recent-played metadata are private to the account.
- Sponsored/promoted entries must be visibly disclosed. Reports, moderation state, and takedown history are required before public listing.

### 4.3 Sipa portal
- Web portal uses the same Popa API and permission checks as the game.
- Account/profile, privacy, friends, conversations, and server directory views.
- Accessible responsive layout, keyboard navigation, and simplified Chinese/English foundations.
- No client-side trust for account identity, moderation, server ownership, or privileges.

### 4.4 Integration and hardening
- Shared API contract and stable error envelope.
- Cross-client consistency, pagination, idempotency, rate limits, content reporting, deletion, and privacy tests.
- Fabric tablet integration is additive; limited mode remains functional when the server component is absent.

## Initial data model (4.1)
Migration `0003_tapa_social.sql` establishes privacy preferences, friend requests, canonical friendships, blocks, direct conversations, conversation membership, messages, and message reports. It does not imply that these features are already exposed by the API.

## Safety and product rules
- No unsolicited mass messaging; block checks apply in both directions.
- Default message policy is friends-only; users may later choose broader access explicitly.
- Online/last-seen visibility defaults to friends-only; server presence is never public by default.
- User-generated content is reportable and removable; moderation actions need an audit trail and appeal path before public launch.
- Message retention, deletion semantics, and moderator access must be documented before public launch.
- Xbox friend sync remains a feasibility investigation, not a dependency.
- No marketplace, cash value, paid promotion, or sponsorship checkout is part of this step.

## Exit criteria
- Friend lifecycle, block precedence, privacy enforcement, and direct messaging pass request-level tests.
- Directory listings have verifiable ownership, moderation, report/takedown, and promotion disclosure.
- Sipa and Fabric surfaces use the same API rules.
- Offline delivery, pagination, duplicate submission, abuse throttling, deletion, and reconnect behavior are tested.
- No Cloudflare deployment is required to complete source-level Step 4 work.
