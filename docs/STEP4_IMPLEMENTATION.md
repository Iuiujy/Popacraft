# Step 4 implementation plan — Tapa / Sipa / Pepa

Step 4 builds the community and discovery layer on top of Popa identity. D1 and Workers Free are approved for implementation and deployment. Do not enable R2, paid plans, paid services, paid email vendors, or paid add-ons. Cloudflare usage must remain within Free allowances; when limits are reached, fail closed with a clear maintenance response instead of upgrading.

## Delivery slices

### 4.1 Tapa social foundation
- Account-scoped privacy preferences with safe defaults.
- Friend requests with explicit accept/decline/cancel and duplicate-request protection.
- Blocking takes precedence over friendship and messaging; blocks must prevent new requests and direct messages in either direction.
- Direct conversations and persisted messages with membership checks, bounded message size, pagination, idempotent client nonces, read cursors, deletion, and report hooks.
- Text-only social posts and a visibility-aware Tapa feed; no media attachments or uploads.
- MVP delivery is persisted/offline-capable API polling. Do not use D1 as a realtime message bus; evaluate Durable Objects/WebSocket separately before enabling realtime.

### 4.2 Pepa discovery
- Server directory entries are separate from server credentials and require owner verification/claim before trusted status.
- Search/filter by supported game version, loader, tags, region, and publication state.
- Account-scoped favorites and recent-visit history; owner-controlled external cover/resource links.
- Server reports automatically move a listing to review after repeated independent reports; moderators can restore or suspend it.
- Favorites and recent-played metadata are private to the account.
- Sponsored/promoted entries are not supported in this step. There is no paid placement. Reports, moderation state, and takedown history are required before public listing.

### 4.3 Sipa portal
- Web portal uses the same Popa API and permission checks as the game.
- Account/profile, session security, privacy, friends, text-only feed, conversations, and server directory views.
- Accessible responsive layout, keyboard navigation, and simplified Chinese/English foundations.
- No client-side trust for account identity, moderation, server ownership, or privileges.

### 4.4 Integration and hardening
- Shared API contract and stable error envelope.
- Cross-client consistency, pagination, idempotency, rate limits, content reporting, deletion, and privacy tests.
- Fabric tablet includes Pepa public server discovery plus Tapa sign-in, friend, conversation, and offline message screens; limited mode remains functional when the server component is absent.

## Initial data model (4.1)
Migration `0006_tapa_social.sql` establishes privacy preferences, friend requests, canonical friendships, blocks, direct conversations, conversation membership, messages, and message reports. Follow-on migrations add Pepa metadata, text-only Tapa posts, and moderation appeals. These tables are exposed through the Worker API and Sipa portal.

## Safety and product rules
- No unsolicited mass messaging; block checks apply in both directions.
- Default message policy is friends-only; users may later choose broader access explicitly.
- Online/last-seen visibility defaults to friends-only; server presence is never public by default.
- User-generated content is reportable and removable; moderation actions are audit logged. Moderator roles are granted administratively, never by public API.
- Message retention, deletion semantics, and moderator access must be documented before public launch.
- Xbox friend sync remains a feasibility investigation, not a dependency.
- No marketplace, cash value, paid promotion, or sponsorship checkout is part of this step.

## Exit criteria
- Friend lifecycle, block precedence, privacy enforcement, direct messaging, feed visibility, and moderation pass request-level tests.
- Directory listings have verifiable ownership, moderation, report/takedown, and promotion disclosure.
- Sipa and Fabric surfaces use the same API rules; game client tokens remain memory-only.
- Offline delivery, pagination, duplicate submission, abuse throttling, deletion, and reconnect behavior are tested.
- D1 migrations 0001–0009 and the Worker deployment are verified on the Free plan; Wrangler migration bookkeeping is recorded. No R2 or paid add-ons are present.


## Free-plan operation and quota behavior
- D1 and Workers are deployed only on the account's Free plan. The app must not trigger an upgrade or add paid products.
- The API must return a structured `503 SERVICE_BUSY` response for D1 quota/availability failures and must not retry in a way that amplifies exhausted quotas.
- No object storage or media uploads exist; all covers and downloads are external links supplied by server owners.
- D1 is persistence, not a realtime bus. The MVP uses pagination/polling; realtime requires a separate design and explicit implementation.
