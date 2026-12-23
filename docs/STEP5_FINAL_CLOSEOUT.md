# Step 5 — Final closeout

## Authentication policy
- Supported entry points: Microsoft account sign-in backed by a Minecraft Java profile, and offline username/password registration.
- Offline accounts require no email, phone number, paid account, or Microsoft identity.
- Offline credentials are intentionally non-recoverable. A lost password means the account is lost.
- Offline accounts cannot link, merge, or migrate to a Microsoft/Minecraft identity.
- Minecraft sign-in identifies a player by the Java profile UUID. The first successful login provisions a Popa account.
- Microsoft, Xbox Live, XSTS, and Minecraft access tokens are discarded after profile validation. Popacraft stores the Minecraft Java UUID and profile name only.
- Passwords are stored as PBKDF2-HMAC-SHA-256 hashes. Session and one-time login tokens are stored as SHA-256 digests.
- Email verification is retired; no email is required to create or access an account.

## Release scope
- Minecraft 1.21.11, Fabric, Java 21.
- Popa, Tapa, Sipa, Pepa; R2 and user-uploaded files are excluded.
- Avatars are derived from Minecraft skins. Server covers and resource/download links remain external HTTPS URLs supplied by server owners.
- Workers Free + D1 Free. No automatic plan upgrades or paid resource provisioning.

## Release gates
1. Run API tests and full migration/schema tests.
2. Build the remapped Fabric JAR with Gradle on Java 21.
3. Apply migration 0010 to production D1.
4. Deploy Worker code and verify /health and Sipa /.
5. Register a Microsoft Entra Web app for personal Microsoft accounts and add the exact redirect URI.
6. Test a new offline account, repeat login, wrong password, duplicate username, and lost-password messaging.
7. Test Microsoft login with an account that owns Minecraft Java; test first-time account provisioning and repeat login.
8. Test the Fabric client in Minecraft 1.21.11 with Fabric Loader and Fabric API.
9. Verify server claim and server credential storage on an actual dedicated server.
10. Review the final JAR, release notes, third-party licenses, and project license before public distribution.

## Manual prerequisites / known limits
- Microsoft Entra app registration is external and must be completed by the project owner. Select personal Microsoft accounts, add the Web platform redirect URI exactly as shown in apps/api/wrangler.toml, and create a client secret. Set MICROSOFT_CLIENT_ID as a Worker plain-text variable and store the secret value as Worker Secret MICROSOFT_CLIENT_SECRET. Never paste the secret into chat or commit it.
- Microsoft account sign-in cannot be production-verified until that app registration is complete.
- The project license is still undecided. Do not publish the source or binary under an assumed open-source license.
- A moderator role must be granted through the documented controlled D1 administrative operation after the owner has an account.
- The first public release still needs a manual Minecraft client and dedicated-server smoke test.
- Offline account loss is irreversible by design; support cannot reset the password or transfer the account.

## Final CI evidence
- Workflow run: 51288896385 (push), conclusion: success.
- Commit: a19ec5004e63114ed36a1f24b48a9903beb3d0de.
- API route tests and migration/schema tests passed; Gradle Java 21 build and JAR artifact upload passed.
- Final remapped binary: popacraft-0.1.0.jar, 29,876 bytes.
- SHA-256: 50137ee6c82199840d6ef0d31ed390638fd976a41f55f31b3d3a1718dc1248e3.
- The JAR was extracted from the CI artifact and its ZIP integrity test passed.
